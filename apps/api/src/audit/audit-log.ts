import { asc, desc, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import type { ActorType, RecordCheck } from '@tarnfield/shared';
import type { Database, Transaction } from '../database/database.module.js';
import { auditEvents } from '../database/schema.js';

export interface AuditEntry {
  submissionId: string | null;
  actorType: ActorType;
  actor: string;
  action: string;
  detail?: Record<string, unknown>;
}

/** JSON with sorted keys, because Postgres does not keep the order they were written in. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

type Row = Omit<typeof auditEvents.$inferSelect, 'hash'>;
const hashOf = (r: Row) =>
  createHash('sha256')
    .update(
      canonical([
        r.seq,
        r.submissionId,
        r.at.toISOString(),
        r.actorType,
        r.actor,
        r.action,
        r.detail,
        r.prevHash,
      ]),
    )
    .digest('hex');

const FIRST = '0'.repeat(64);
const AUDIT_LOCK = 720_501;

/**
 * Adds an event in the caller's transaction, so an action and its record are saved together or
 * not at all. Each event carries the hash of the one before it: changing or removing an old one
 * breaks every hash after it.
 */
export async function recordEvent(tx: Transaction, entry: AuditEntry): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${AUDIT_LOCK})`);
  const [last] = await tx.select().from(auditEvents).orderBy(desc(auditEvents.seq)).limit(1);
  const row: Row = {
    seq: (last?.seq ?? 0) + 1,
    submissionId: entry.submissionId,
    at: new Date(),
    actorType: entry.actorType,
    actor: entry.actor,
    action: entry.action,
    detail: JSON.parse(JSON.stringify(entry.detail ?? {})),
    prevHash: last?.hash ?? FIRST,
  };
  await tx.insert(auditEvents).values({ ...row, hash: hashOf(row) });
}

export async function verifyChain(db: Database): Promise<RecordCheck> {
  const rows = await db.select().from(auditEvents).orderBy(asc(auditEvents.seq));
  let prev = FIRST;
  for (const [i, row] of rows.entries()) {
    if (row.seq !== i + 1 || row.prevHash !== prev || hashOf(row) !== row.hash) {
      return { ok: false, events: rows.length, brokenAt: row.seq };
    }
    prev = row.hash;
  }
  return { ok: true, events: rows.length, brokenAt: null };
}
