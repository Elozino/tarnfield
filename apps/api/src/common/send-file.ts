import type { Response } from 'express';

/** Sends a file a broker gave us, for the browser to save. */
export function sendFile(response: Response, file: { name: string; original: Buffer }) {
  // As an attachment: a file from outside must never run as a page of ours.
  response.attachment(file.name);
  response.send(file.original);
}
