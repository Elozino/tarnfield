import { strFromU8, unzipSync } from 'fflate';
import { type Stream, streamsIn } from './old-office-file.js';

/** Looks inside Word and Excel files, new and old, for what `find-threat.ts` turns away. */

const Threat = {
  macro: 'contains a macro',
  hiddenFile: 'has another file hidden inside it',
  outside: 'pulls in data from somewhere else',
  program: 'tries to start another program',
  locked: 'is locked, so it cannot be checked',
  damaged: 'is damaged, so it cannot be checked',
} as const;

/* New files (.xlsx, .docx) are a zip of many small ones. */

const PART_THREATS: [RegExp, string][] = [
  [/vbaProject|macrosheets|dialogsheets/i, Threat.macro],
  [/embeddings\/|oleObject|activeX|afchunk/i, Threat.hiddenFile],
  [/externalLinks\//i, Threat.outside],
  [/\.(exe|dll|js|vbs|bat|cmd|scr|ps1|jar)$/i, 'has a program hidden inside it'],
];
const LINKS = /\.rels$/i;
const WORDS = /^word\/[^/]+\.xml$/i;

/** `maxUnpacked` is how large everything inside may be together, in bytes. */
export function threatInOfficeZip(bytes: Buffer, maxUnpacked: number): string | null {
  const names: string[] = [];
  let unpacked = 0;
  try {
    // Only reads the list of what is inside. Nothing is unpacked.
    unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        names.push(name);
        unpacked += originalSize;
        return false;
      },
    });
    if (unpacked > maxUnpacked) return 'unpacks to far more than its size';
    const part = PART_THREATS.find(([pattern]) => names.some((name) => pattern.test(name)));
    return part?.[1] ?? threatInParts(bytes);
  } catch {
    return Threat.damaged;
  }
}

/** A Word file can fetch its macros from a web address, or start a program from a field. */
function threatInParts(bytes: Buffer): string | null {
  const parts = Object.entries(
    unzipSync(bytes, { filter: ({ name }) => LINKS.test(name) || WORDS.test(name) }),
  ).map(([name, data]) => ({ name, text: strFromU8(data) }));
  if (parts.some(({ name, text }) => LINKS.test(name) && hasOutsideLink(text)))
    return Threat.outside;
  if (parts.some(({ name, text }) => WORDS.test(name) && startsProgram(text)))
    return Threat.program;
  return null;
}

/** Links a person has to click are fine. So is a template on the sender's own disk. */
function hasOutsideLink(links: string): boolean {
  return [...links.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].some(([link]) => {
    const attribute = (name: string) =>
      new RegExp(String.raw`\b${name}\s*=\s*["']([^"']*)`).exec(link)?.[1] ?? '';
    return (
      /external/i.test(attribute('TargetMode')) &&
      !/\/hyperlink$/i.test(attribute('Type')) &&
      !/^file:\/\/\/[a-z]:/i.test(attribute('Target'))
    );
  });
}

/** A DDE field runs a command. Its name can be split over several pieces of text. */
function startsProgram(xml: string): boolean {
  const fields = [
    ...xml.matchAll(/<(?:\w+:)?instrText\b[^>]*>([^<]*)|\binstr\s*=\s*["']([^"']*)/g),
  ].map(([, text, attribute]) => text ?? ` ${attribute ?? ''}`);
  const plain = fields
    .join('')
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex: string, code: string) =>
      String.fromCodePoint(Number.parseInt(code, hex ? 16 : 10)),
    );
  return /DDE(AUTO)?\b/i.test(plain);
}

/* Old files (.xls, .doc) are a small file system of folders and streams. So is a new file locked with a password. */

const STREAM_THREATS: [RegExp, string][] = [
  [/_VBA_PROJECT|(^|\/)(Macros|VBA)\//i, Threat.macro],
  [/^(EncryptedPackage|EncryptionInfo)$|DataSpaces/i, Threat.locked],
  // The properties newer versions of Word add are the only folder that belongs here.
  [/^(?!MsoDataStore\/).*\/.|^Ctls$|Ole10Native|^Package$/i, Threat.hiddenFile],
];

export function threatInOldOffice(bytes: Buffer): string | null {
  let streams: Stream[];
  try {
    streams = streamsIn(bytes);
  } catch {
    return Threat.damaged;
  }
  const known = STREAM_THREATS.find(([pattern]) => streams.some(({ path }) => pattern.test(path)));
  if (known) return known[1];
  for (const { path, content } of streams) {
    const threat = /^(Workbook|Book)$/i.test(path)
      ? threatInWorkbook(content)
      : /^WordDocument$/i.test(path)
        ? threatInWordDocument(content)
        : null;
    if (threat) return threat;
  }
  return null;
}

/** What the parts of an old workbook are called in Microsoft's description of the format. */
const WorkbookRecord = { filePass: 0x2f, boundSheet: 0x85, supBook: 0x1_ae };
const SHEET_TYPE_AT = 5;
const MACRO_SHEETS = [1, 6];
/** A link to this same workbook, or to an add-in's functions. Any other leads to another file. */
const OWN_LINKS = [0x04_01, 0x3a_01];

function threatInWorkbook(workbook: Buffer): string | null {
  for (let at = 0; at + 4 <= workbook.length;) {
    const kind = workbook.readUInt16LE(at);
    const body = workbook.subarray(at + 4, at + 4 + workbook.readUInt16LE(at + 2));
    if (kind === WorkbookRecord.filePass) return Threat.locked;
    if (kind === WorkbookRecord.boundSheet && MACRO_SHEETS.includes(body[SHEET_TYPE_AT] ?? 0))
      return Threat.macro;
    if (
      kind === WorkbookRecord.supBook &&
      !(body.length === 4 && OWN_LINKS.includes(body.readUInt16LE(2)))
    )
      return Threat.outside;
    at += 4 + body.length;
  }
  return null;
}

const WORD_FLAGS_AT = 0x0a;
const IS_ENCRYPTED = 0x01_00;
const FIELD_MARK = '\u0013';

function threatInWordDocument(document: Buffer): string | null {
  if (document.length < WORD_FLAGS_AT + 2) return Threat.damaged;
  if (document.readUInt16LE(WORD_FLAGS_AT) & IS_ENCRYPTED) return Threat.locked;
  // Letters take one byte or two, and the second is always empty in a command.
  const text = document.toString('latin1').replaceAll('\0', '');
  const fields = text.split(FIELD_MARK).slice(1);
  return fields.some((field) => /^\s*DDE/i.test(field)) ? Threat.program : null;
}
