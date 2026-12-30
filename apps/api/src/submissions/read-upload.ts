import { BadRequestException } from '@nestjs/common';
import type { Upload } from '@tarnfield/shared';
import readExcel, { readSheetNames } from 'read-excel-file/node';
import { extractText, getDocumentProxy } from 'unpdf';
import type { IncomingFile } from './submissions.service.js';

const MAX_TEXT = 200_000;
const MAX_SHEETS = 20;

const PDF = 'application/pdf';
const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TEXT = 'text/plain';

interface Reader {
  mimeType: string;
  read: (bytes: Buffer, name: string) => Promise<string>;
}
/** One for each kind of file brokers send. */
const READERS: Record<string, Reader> = {
  pdf: { mimeType: PDF, read: readPdf },
  xlsx: { mimeType: EXCEL, read: readSpreadsheet },
  txt: { mimeType: TEXT, read: readPlain },
  csv: { mimeType: TEXT, read: readPlain },
  md: { mimeType: TEXT, read: readPlain },
};

/** Turns a file into the text the agents read and quotes are checked against. */
export async function readUpload(file: Upload): Promise<IncomingFile> {
  const { name, kind } = file;
  const reader = READERS[name.split('.').at(-1)?.toLowerCase() ?? ''];
  if (!reader) throw new BadRequestException(`${name}: use PDF, Excel (.xlsx), CSV or text files.`);
  const original = Buffer.from(file.base64, 'base64');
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

/** Every sheet, one row to a line, with bars between the cells. */
async function readSpreadsheet(bytes: Buffer, name: string) {
  try {
    const names = (await readSheetNames(bytes)).slice(0, MAX_SHEETS);
    const sheets = await Promise.all(
      names.map(async (sheet) => {
        const rows = await readExcel(bytes, { sheet });
        const lines = rows.map((row) =>
          row
            .map(cellText)
            .join(' | ')
            .replace(/[\s|]+$/, ''),
        );
        return [`Sheet: ${sheet}`, ...lines.filter(Boolean)].join('\n');
      }),
    );
    return sheets.join('\n\n');
  } catch {
    throw new BadRequestException(`${name} could not be opened as an Excel file.`);
  }
}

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
