import { DocumentKind, type Upload } from '@tarnfield/shared';

type UploadKind = Upload['kind'];
export interface PickedFile {
  file: File;
  kind: UploadKind;
}
export const UPLOAD_KINDS: [UploadKind, string][] = [
  [DocumentKind.application, 'Application form'],
  [DocumentKind.schedule, 'Locations and values'],
  [DocumentKind.claims, 'Claims history'],
  [DocumentKind.other, 'Something else'],
];
const CHUNK = 0x80_00;

export function guessKind(name: string): UploadKind {
  if (/appl/i.test(name)) return DocumentKind.application;
  if (/loc|sched|value|sov/i.test(name)) return DocumentKind.schedule;
  if (/claim|loss/i.test(name)) return DocumentKind.claims;
  return DocumentKind.other;
}

async function toUpload({ file, kind }: PickedFile): Promise<Upload> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  // In pieces: a large file is more arguments than one call can take.
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return { name: file.name, kind, base64: btoa(binary) };
}
export const toUploads = (files: PickedFile[]) => Promise.all(files.map(toUpload));
