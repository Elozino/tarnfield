import type { Transaction } from '../database/database.module.js';
import { jobs } from '../database/schema.js';
import type { JobKind } from './job-queue.types.js';

/** How long the worker keeps looking every second after new work. */
const BUSY_MS = 3 * 60_000;
let busyUntil = 0;

export const isBusy = () => Date.now() < busyUntil;
export const stayBusy = () => {
  busyUntil = Date.now() + BUSY_MS;
};

/** Queues preparation in the caller's transaction, so a saved submission always has its job. */
export async function enqueue(tx: Transaction, submissionId: string, kind: JobKind) {
  await tx.insert(jobs).values({ submissionId, kind });
  stayBusy();
}
