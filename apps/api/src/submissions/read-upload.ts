import { BadRequestException } from '@nestjs/common';
import type { Upload } from '@tarnfield/shared';
import { extractText, getDocumentProxy } from 'unpdf';
import type { IncomingFile } from './submissions.service.js';

const MAX_TEXT = 200_000;

/** Turns an uploaded file into the text the agents read and quotes are checked against. */
export async function readUpload(file: Upload): Promise<IncomingFile> {
  const bytes = Buffer.from(file.base64, 'base64');
  let content: string;
  if (/\.pdf$/i.test(file.name)) {
    try {
      const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), {
        mergePages: true,
      });
      content = text;
    } catch {
      throw new BadRequestException(`${file.name} could not be opened as a PDF.`);
    }
    if (!content.trim())
      throw new BadRequestException(
        `${file.name} is a scan with no readable text. Send a PDF with selectable text.`,
      );
  } else if (/\.(txt|csv|md)$/i.test(file.name)) {
    content = new TextDecoder().decode(bytes);
  } else {
    throw new BadRequestException(`${file.name}: use PDF, TXT or CSV files.`);
  }
  // Postgres text cannot hold a null character.
  content = content.replaceAll('\u0000', '');
  if (!content.trim()) throw new BadRequestException(`${file.name} is empty.`);
  if (content.length > MAX_TEXT) throw new BadRequestException(`${file.name} is too long to read.`);
  return { kind: file.kind, name: file.name, content };
}
