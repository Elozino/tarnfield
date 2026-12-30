import { readdirSync, readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { findThreat } from './find-threat.js';

const file = (text: string) => Buffer.from(text, 'latin1');
const pdf = (body: string) => file(`%PDF-1.7\n${body}\n%%EOF`);
const packed = (body: string) =>
  pdf(`<< /Filter /FlateDecode >>\nstream\n${deflateSync(body).toString('latin1')}\nendstream`);
const xlsx = (...names: string[]) =>
  Buffer.from(
    zipSync(Object.fromEntries(['xl/workbook.xml', ...names].map((n) => [n, new Uint8Array(4)]))),
  );

describe('findThreat', () => {
  it.each([
    ['a script in a PDF', pdf('/OpenAction << /S /JavaScript /JS (app.alert) >>'), 'a script'],
    ['a script packed out of sight', packed('<< /S /JavaScript >>'), 'a script'],
    ['a script written in codes', pdf('/S /J#61vaScript'), 'a script'],
    ['a PDF that starts a program', pdf('/S /Launch /F (cmd.exe)'), 'start another program'],
    ['a file inside a PDF', pdf('/Type /EmbeddedFile'), 'hidden inside'],
    ['a locked PDF', pdf('/Encrypt 5 0 R'), 'locked'],
    ['a macro', xlsx('xl/vbaProject.bin'), 'a macro'],
    ['a file inside a spreadsheet', xlsx('xl/embeddings/oleObject1.bin'), 'hidden inside'],
    ['a link to outside', xlsx('xl/externalLinks/externalLink1.xml'), 'somewhere else'],
    ['a locked spreadsheet', file('\u00D0\u00CF\u0011\u00E0'), 'locked'],
    ['a damaged spreadsheet', file('PK\u0003\u0004 not really'), 'damaged'],
    ['a program called .pdf', file('MZ\u0090\u0000'), 'a program'],
    ['a PDF that swells when opened', packed('a'.repeat(61_000_000)), 'far more than its size'],
    [
      'the standard test virus',
      file(`X5O!P%@AP[4\\PZX54(P^)7CC)7}${'$EICAR-STANDARD-ANTIVIRUS'}-TEST-FILE!$H+H*`),
      'known virus',
    ],
  ])('catches %s', (_, bytes, reason) => expect(findThreat(bytes)).toContain(reason));

  it('lets every clean sample through', () => {
    const folder = new URL('../../samples/', import.meta.url).pathname;
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(
      (name) => /\.\w+$/.test(name) && !name.startsWith('harlow'),
    );
    expect(files.length).toBeGreaterThan(20);
    for (const name of files) expect(findThreat(readFileSync(folder + name)), name).toBeNull();
  });
  it('does not mind the word JavaScript in the text of an email', () => {
    expect(findThreat(file('We build JavaScript apps.'))).toBeNull();
  });
});
