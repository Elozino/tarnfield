import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { BadRequestException } from '@nestjs/common';
import type { Upload } from '@tarnfield/shared';
import { read as readWorkbook, utils } from '@e965/xlsx';
import readExcel, { readSheetNames } from 'read-excel-file/node';
import { extractText, getDocumentProxy } from 'unpdf';
import WordExtractor from 'word-extractor';
import { findThreat } from './find-threat.js';
import type { BlockedFile, IncomingFile } from './submissions.service.js';

const MAX_TEXT = 200_000;
const MAX_SHEETS = 20;
const WORD_TIMEOUT_MS = 5000;
/** How every Office file from before 2007 begins. */
const OLD_OFFICE_START = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);

const PDF = 'application/pdf';
const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const OLD_EXCEL = 'application/vnd.ms-excel';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OLD_WORD = 'application/msword';
const TEXT = 'text/plain';

interface Reader {
  mimeType: string;
  read: (bytes: Buffer, name: string) => Promise<string>;
}
/** One for each kind of file brokers send. */
const READERS: Record<string, Reader> = {
  pdf: { mimeType: PDF, read: readPdf },
  xlsx: { mimeType: EXCEL, read: readSpreadsheet },
  xls: { mimeType: OLD_EXCEL, read: readOldSpreadsheet },
  docx: { mimeType: WORD, read: readWord },
  doc: { mimeType: OLD_WORD, read: readWord },
  txt: { mimeType: TEXT, read: readPlain },
  csv: { mimeType: TEXT, read: readPlain },
  md: { mimeType: TEXT, read: readPlain },
};

/** What came with an email, once every file has been checked. */
export interface OpenedUploads {
  files: IncomingFile[];
  blocked: BlockedFile[];
}

/** Checks each file before opening it. A dangerous one is not read, and not kept. */
export async function openUploads(uploads: Upload[]): Promise<OpenedUploads> {
  const checked = uploads.map(({ name, kind, base64 }) => {
    const original = Buffer.from(base64, 'base64');
    return { name, kind, original, threat: findThreat(original) };
  });
  return {
    files: await Promise.all(checked.filter(({ threat }) => !threat).map(readFile)),
    blocked: checked.flatMap(({ name, original, threat }) =>
      threat ? [{ name, threat, sha256: createHash('sha256').update(original).digest('hex') }] : [],
    ),
  };
}

/** Turns a file into the text the agents read and quotes are checked against. */
async function readFile({
  name,
  kind,
  original,
}: Pick<IncomingFile, 'name' | 'kind' | 'original'>): Promise<IncomingFile> {
  const reader = READERS[name.split('.').at(-1)?.toLowerCase() ?? ''];
  if (!reader)
    throw new BadRequestException(
      `${name}: use PDF, Word, Excel (.xlsx or .xls), CSV or text files.`,
    );
  // Postgres text cannot hold a null character.
  const content = (await reader.read(original, name)).replaceAll('\u0000', '').trim();
  if (!content) throw new BadRequestException(`${name} is empty.`);
  if (content.length > MAX_TEXT) throw new BadRequestException(`${name} is too long to read.`);
  return { kind, name, content, original, mimeType: reader.mimeType };
}

async function readPdf(bytes: Buffer, name: string) {
  const pages = await getDocumentProxy(new Uint8Array(bytes))
    .then((pdf) => extractText(pdf))
    .catch(() => {
      throw new BadRequestException(`${name} could not be opened as a PDF.`);
    });
  const text = pages.text.join('\n\n');
  if (text.trim()) return text;
  throw new BadRequestException(
    `${name} is a scan with no readable text. Send a PDF with selectable text.`,
  );
}

const notExcel = (name: string) =>
  new BadRequestException(`${name} could not be opened as an Excel file.`);

/** A sheet under its name, one row to a line, with bars between the cells. */
function sheetText(name: string, rows: unknown[][]): string {
  const lines = rows.map((row) =>
    Array.from(row, cellText)
      .join(' | ')
      .replace(/[\s|]+$/, ''),
  );
  return [`Sheet: ${name}`, ...lines.filter(Boolean)].join('\n');
}

async function readSpreadsheet(bytes: Buffer, name: string) {
  try {
    const names = (await readSheetNames(bytes)).slice(0, MAX_SHEETS);
    const sheets = await Promise.all(
      names.map(async (sheet) => sheetText(sheet, await readExcel(bytes, { sheet }))),
    );
    return sheets.join('\n\n');
  } catch {
    throw notExcel(name);
  }
}

/** Excel 97 to 2003. */
function readOldSpreadsheet(bytes: Buffer, name: string) {
  // The library also opens web pages and plain text as if they were sheets.
  if (!bytes.subarray(0, 4).equals(OLD_OFFICE_START)) throw notExcel(name);
  try {
    const book = readWorkbook(bytes, { dense: true, cellDates: true });
    const sheets = book.SheetNames.slice(0, MAX_SHEETS).map((sheet) =>
      sheetText(
        sheet,
        utils.sheet_to_json<unknown[]>(book.Sheets[sheet]!, { header: 1, raw: true, UTC: true }),
      ),
    );
    return Promise.resolve(sheets.join('\n\n'));
  } catch {
    throw notExcel(name);
  }
}

/** Old and new Word files: what is on the page, then the notes and comments. */
async function readWord(bytes: Buffer, name: string) {
  // Given a damaged file, the library can wait for ever instead of saying so.
  const tooLong = setTimeout(WORD_TIMEOUT_MS).then(() => Promise.reject(new Error('Too slow')));
  const word = await Promise.race([new WordExtractor().extract(bytes), tooLong]).catch(() => {
    throw new BadRequestException(`${name} could not be opened as a Word document.`);
  });
  const parts = [
    withoutRepeats(word.getHeaders({ includeFooters: false })),
    word.getBody(),
    word.getTextboxes(),
    withoutRepeats(word.getFooters()),
    word.getFootnotes(),
    word.getEndnotes(),
    word.getAnnotations(),
  ];
  const text = parts
    .map((part) => part.split('\n').map(tableRow).join('\n').trim())
    .filter(Boolean)
    .join('\n\n');
  if (text) return text;
  throw new BadRequestException(
    `${name} has no words in it, only pictures at most. Send a PDF with selectable text.`,
  );
}

/** A table's row ends with a tab. It reads like a row in a spreadsheet, with bars. */
const tableRow = (line: string) =>
  line.endsWith('\t')
    ? line
        .split('\t')
        .map((cell) => cell.trim())
        .join(' | ')
        .replace(/[\s|]+$/, '')
    : line;

/** An old file keeps the same header once for each kind of page. */
const withoutRepeats = (text: string) => [...new Set(text.split('\n'))].join('\n');

/** Dates as YYYY-MM-DD, and large numbers with commas, so a person can read them too. */
function cellText(cell: unknown): string {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  if (typeof cell === 'number' && Math.abs(cell) >= 10_000) return cell.toLocaleString('en-US');
  if (typeof cell === 'number' || typeof cell === 'boolean') return String(cell);
  return typeof cell === 'string' ? cell.replace(/\s+/g, ' ').trim() : '';
}

function readPlain(bytes: Buffer) {
  return Promise.resolve(new TextDecoder().decode(bytes));
}
