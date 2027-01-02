import { readdirSync, readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { CFB } from '@e965/xlsx';
import { strToU8, zipSync } from 'fflate';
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

const docx = (parts: Record<string, string>) =>
  Buffer.from(
    zipSync(Object.fromEntries(Object.entries(parts).map(([name, text]) => [name, strToU8(text)]))),
  );
const link = (type: string, target: string) =>
  docx({
    'word/document.xml': '<w:p/>',
    'word/_rels/settings.xml.rels': `<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}" TargetMode="External"/>`,
  });
/** A file from before 2007, with the streams named here. */
const old = (streams: Record<string, Buffer>) => {
  const container = CFB.utils.cfb_new();
  for (const [path, content] of Object.entries(streams))
    CFB.utils.cfb_add(container, `/${path}`, content);
  return Buffer.from(CFB.write(container, { type: 'buffer' }) as Uint8Array);
};
/** One record in an old workbook: what it is, how long it is, and what it says. */
const record = (kind: number, hex: string) => {
  const body = Buffer.from(hex, 'hex');
  const head = Buffer.alloc(4);
  head.writeUInt16LE(kind, 0);
  head.writeUInt16LE(body.length, 2);
  return Buffer.concat([head, body]);
};
const ANY = Buffer.alloc(20);
/** Leads the first stream's map back to its own start. */
const inACircle = () => {
  const bytes = old({ Workbook: Buffer.alloc(9000) });
  const map = (bytes.readUInt32LE(0x4c) + 1) * 512;
  const last = [...Array(128).keys()].findLast((i) => {
    const next = bytes.readUInt32LE(map + i * 4);
    return next < 128 && next === i + 1;
  })!;
  bytes.writeUInt32LE(last, map + last * 4);
  return bytes;
};

describe('findThreat', () => {
  it.each([
    ['a script in a PDF', pdf('/OpenAction << /S /JavaScript /JS (app.alert) >>'), 'a script'],
    ['a script packed out of sight', packed('<< /S /JavaScript >>'), 'a script'],
    ['a script written in codes', pdf('/S /J#61vaScript'), 'a script'],
    ['a script kept elsewhere in the file', pdf('/JS 12 0 R'), 'a script'],
    ['a PDF that starts a program', pdf('/S /Launch /F (cmd.exe)'), 'start another program'],
    ['a file inside a PDF', pdf('/Type /EmbeddedFile'), 'hidden inside'],
    ['a locked PDF', pdf('/Encrypt 5 0 R'), 'locked'],
    ['a macro', xlsx('xl/vbaProject.bin'), 'a macro'],
    ['a file inside a spreadsheet', xlsx('xl/embeddings/oleObject1.bin'), 'hidden inside'],
    ['a link to outside', xlsx('xl/externalLinks/externalLink1.xml'), 'somewhere else'],
    ['a locked spreadsheet', old({ EncryptedPackage: ANY, EncryptionInfo: ANY }), 'locked'],
    [
      'a macro in an old workbook',
      old({ Workbook: ANY, '_VBA_PROJECT_CUR/VBA/dir': ANY }),
      'macro',
    ],
    ['a macro in an old Word file', old({ WordDocument: ANY, 'Macros/VBA/dir': ANY }), 'macro'],
    ['a macro sheet', old({ Workbook: record(0x85, '0000000000010100') }), 'macro'],
    ['a file inside an old workbook', old({ Workbook: ANY, 'MBD01/Package': ANY }), 'hidden'],
    ['a locked old workbook', old({ Workbook: record(0x2f, '00') }), 'locked'],
    ['a locked old Word file', old({ WordDocument: Buffer.alloc(20, 1) }), 'locked'],
    [
      'an old workbook that uses another',
      old({ Workbook: record(0x1_ae, '01000a0000612e786c73') }),
      'somewhere else',
    ],
    [
      'a field in an old Word file',
      old({ WordDocument: file(`${'\0'.repeat(20)}\u0013 DDEAUTO x`) }),
      'start another program',
    ],
    ['an old file whose map goes in a circle', inACircle(), 'damaged'],
    ['an old file cut short', file('\u00D0\u00CF\u0011\u00E0'), 'damaged'],
    [
      'a Word file that fetches a template',
      link('attachedTemplate', 'https://x.example/a.dotm'),
      'somewhere else',
    ],
    [
      'a Word field split in two',
      docx({
        'word/document.xml':
          '<w:instrText> DDE</w:instrText><w:t>x</w:t><w:instrText xml:space="preserve">AUTO cmd</w:instrText>',
      }),
      'start another program',
    ],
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
      (name) => /\.\w+$/.test(name) && !/^(harlow|wexford)/.test(name),
    );
    expect(files.length).toBeGreaterThan(20);
    for (const name of files) expect(findThreat(readFileSync(folder + name)), name).toBeNull();
  });
  it.each([
    ['a link to click in a Word file', link('hyperlink', 'https://x.example')],
    ['a template on the sender’s own disk', link('attachedTemplate', 'file:///C:\\a.dotx')],
    ['an old workbook that links to itself', old({ Workbook: record(0x1_ae, '01000104') })],
  ])('does not mind %s', (_, bytes) => expect(findThreat(bytes)).toBeNull());
  it('does not mistake the pixels of a scan for a script', () =>
    expect(findThreat(pdf('stream\n\u00ff/JS \u0080\u0001endstream'))).toBeNull());
  it('does not mind the word JavaScript in the text of an email', () => {
    expect(findThreat(file('We build JavaScript apps.'))).toBeNull();
  });
});
