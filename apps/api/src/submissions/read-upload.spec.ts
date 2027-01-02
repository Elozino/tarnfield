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

describe('openUploads', () => {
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
