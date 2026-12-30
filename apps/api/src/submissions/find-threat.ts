import { inflateSync } from 'node:zlib';
import { unzipSync } from 'fflate';

/**
 * Looks for the ways a document can carry a virus, before anything opens it. It is strict on
 * purpose: an application form has no need of a script or a macro, so one is reason enough.
 *
 * It is not an antivirus engine. It does not know viruses by name, and it does not need to: it
 * turns away what they travel in. Tarnfield's own scanner would sit in front of it.
 */

const MAX_UNPACKED = 60_000_000;
/** The industry's harmless test file, which every scanner is expected to catch. */
const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE'].join('');

const STARTS = {
  pdf: '%PDF-',
  zip: 'PK\u0003\u0004',
  /** Old Office files, and new ones that are locked with a password. */
  office: '\u00D0\u00CF\u0011\u00E0',
};
const PROGRAMS = ['MZ', '\u007FELF', '\u00CF\u00FA\u00ED\u00FE', '\u00CA\u00FE\u00BA\u00BE', '#!'];

/** What is wrong with a file, to go after its name, or null when nothing is. */
export function findThreat(bytes: Buffer): string | null {
  const text = bytes.toString('latin1');
  if (PROGRAMS.some((start) => text.startsWith(start))) return 'is a program, not a document';
  if (text.includes(EICAR)) return 'contains a known virus signature';
  if (text.slice(0, 1024).includes(STARTS.pdf)) return threatInPdf(text);
  if (text.startsWith(STARTS.office)) return 'is locked or too old to be checked';
  if (text.startsWith(STARTS.zip)) return threatInSpreadsheet(bytes);
  return null;
}

const PDF_THREATS: [RegExp, string][] = [
  [/\/(JavaScript|JS)\b/, 'contains a script'],
  [/\/Launch\b/, 'tries to start another program'],
  [/\/EmbeddedFiles?\b/, 'has another file hidden inside it'],
  [/\/RichMedia\b/, 'contains active media'],
];

function threatInPdf(text: string): string | null {
  if (/\/Encrypt\b/.test(text)) return 'is locked, so it cannot be checked';
  let unpacked = 0;
  const parts = [text];
  // Most of a PDF is packed into streams, and that is where a script would hide.
  for (const { index, 0: opening } of text.matchAll(/stream\r?\n/g)) {
    const start = index + opening.length;
    const end = text.indexOf('endstream', start);
    if (end < 0) break;
    const part = unpack(Buffer.from(text.slice(start, end), 'latin1'), MAX_UNPACKED - unpacked);
    if (part === TOO_LARGE) return UNPACKS_TOO_LARGE;
    unpacked += part.length;
    parts.push(part);
  }
  for (const part of parts) {
    // A name can be disguised by writing letters as codes: /J#61vaScript.
    const plain = part.replace(/#([0-9a-f]{2})/gi, (_, code: string) =>
      String.fromCharCode(Number.parseInt(code, 16)),
    );
    const threat = PDF_THREATS.find(([pattern]) => pattern.test(plain));
    if (threat) return threat[1];
  }
  return null;
}

const TOO_LARGE = Symbol('too large');
const UNPACKS_TOO_LARGE = 'unpacks to far more than its size';

function unpack(packed: Buffer, limit: number): string | typeof TOO_LARGE {
  try {
    return inflateSync(packed, { maxOutputLength: Math.max(limit, 1) }).toString('latin1');
  } catch (error) {
    const isTooLarge = error instanceof RangeError;
    // Anything else is a picture or a font, packed another way.
    return isTooLarge ? TOO_LARGE : '';
  }
}

const SPREADSHEET_THREATS: [RegExp, string][] = [
  [/vbaProject|macrosheets|dialogsheets/i, 'contains a macro'],
  [/embeddings\/|oleObject|activeX/i, 'has another file hidden inside it'],
  [/externalLinks\//i, 'pulls in data from somewhere else'],
  [/\.(exe|dll|js|vbs|bat|cmd|scr|ps1|jar)$/i, 'has a program hidden inside it'],
];

function threatInSpreadsheet(bytes: Buffer): string | null {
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
  } catch {
    return 'is damaged, so it cannot be checked';
  }
  if (unpacked > MAX_UNPACKED) return UNPACKS_TOO_LARGE;
  const threat = SPREADSHEET_THREATS.find(([pattern]) => names.some((name) => pattern.test(name)));
  return threat?.[1] ?? null;
}
