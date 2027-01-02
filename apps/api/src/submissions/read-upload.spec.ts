import { readFile } from 'node:fs/promises';
import { DocumentKind } from '@tarnfield/shared';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { openUploads } from './read-upload.js';

const upload = (name: string, bytes: Uint8Array) => ({
  name,
  kind: DocumentKind.other,
  base64: Buffer.from(bytes).toString('base64'),
});
/** Made by LibreOffice and Word's own format library, not by the code under test. */
const fixture = (name: string) => readFile(new URL(`../../test/files/${name}`, import.meta.url));
const textOf = async (name: string) => {
  const { files, blocked } = await openUploads([upload(name, await fixture(name))]);
  expect(blocked).toEqual([]);
  return files[0]!;
};

const stream = (head: string, body: string) =>
  `<< ${head} /Length ${body.length} >>\nstream\n${body}\nendstream`;
/** Which object in the PDF is this page. */
const at = (page: number) => 5 + page * 2;
/** A PDF with these pages: words, or a picture, or nothing at all. */
const pdf = (...pages: { words?: string; picture?: boolean }[]) => {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${at(i)} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream(
      '/Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceGray',
      'x',
    ),
    ...pages.flatMap(({ words, picture }, i) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${at(i) + 1} 0 R /Resources << /Font << /F 3 0 R >> /XObject << /P 4 0 R >> >> >>`,
      stream(
        '',
        (words ? `BT /F 12 Tf 72 700 Td (${words}) Tj ET ` : '') +
          (picture ? 'q 612 0 0 792 0 0 cm /P Do Q' : ''),
      ),
    ]),
  ];
  let file = '%PDF-1.4\n';
  const places = objects.map((object, i) => {
    const place = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(place).padStart(10, '0')} 00000 n \n`;
  });
  const size = objects.length + 1;
  return Buffer.from(
    `${file}xref\n0 ${size}\n0000000000 65535 f \n${places.join('')}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF`,
    'latin1',
  );
};
const contentOf = async (bytes: Buffer) =>
  (await openUploads([upload('form.pdf', bytes)])).files[0]!.content;

describe('openUploads', () => {
  it('reads a PDF with words, and does not mind a blank page', async () => {
    expect(await contentOf(pdf({ words: 'Annual revenue' }, {}))).toBe('Annual revenue');
  });

  it('leaves a scan without words, even when only one page is scanned', async () => {
    expect(await contentOf(pdf({ picture: true }))).toBe('');
    expect(await contentOf(pdf({ words: 'Cover letter' }, { picture: true }))).toBe('');
  });

  it('refuses a scan that is too long to copy out at once', async () => {
    const long = pdf(...Array.from({ length: 11 }, () => ({ picture: true })));
    await expect(contentOf(long)).rejects.toThrow('Send up to 10 pages');
  });

  it('reads an older Word file, with its header', async () => {
    const { content, mimeType } = await textOf('Application form.doc');
    expect(mimeType).toBe('application/msword');
    expect(content.split('\n').filter(Boolean)).toEqual([
      'Pike and Lowe',
      'Commercial property and general liability application',
      'Business name: Bramley Garden Centers',
      'Annual revenue: $4,800,000',
      `The owner's note: "no changes" - as before`,
    ]);
  });

  it('reads a table in Word as rows with bars, and keeps an empty cell in its place', async () => {
    const { content } = await textOf('Claims history.docx');
    expect(content).toContain(
      'Date | Type | Paid\n2025-07-19 | Guest slip and fall | $22,500\n2026-02-03 |  | $1,200',
    );
  });

  it('reads an older Excel file the way it reads a new one', async () => {
    const { content } = await textOf('Claims history.xls');
    expect(content).toBe(
      'Sheet: Claims\nDate | Type | Paid\n2025-07-19 | Guest slip and fall | 22,500',
    );
  });

  it.each([
    ['a web page named .xls', 'rates.xls', Buffer.from('<table><tr><td>1</td></tr></table>')],
    ['a text file named .doc', 'form.doc', Buffer.from('Business name: x')],
    ['a zip that is no Word file', 'form.docx', zipSync({ 'a.txt': new Uint8Array(4) })],
  ])('refuses %s', async (_, name, bytes) => {
    await expect(openUploads([upload(name, bytes)])).rejects.toThrow(`${name} could not be opened`);
  });
});
