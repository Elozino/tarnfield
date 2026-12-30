import { Injectable, NotFoundException } from '@nestjs/common';
import {
  DocumentKind,
  type QueueItem,
  type QueueView,
  type SubmissionDetail,
  SubmissionStatus,
} from '@tarnfield/shared';
import { asc, count, desc, eq, ilike, inArray, notInArray, or, sql } from 'drizzle-orm';
import { type Database, InjectDb } from '../database/database.module.js';
import {
  agentRuns,
  auditEvents,
  corrections,
  decisions,
  documents,
  messages,
  people,
  policyRecords,
  preparations,
  submissions,
} from '../database/schema.js';
import { SAMPLES } from '../samples/samples.js';

const iso = <T extends { createdAt: Date }>(r: T) => ({
  ...r,
  createdAt: r.createdAt.toISOString(),
});

/** Everything the screens and the record read. Nothing here changes anything. */
@Injectable()
export class SubmissionQueriesService {
  constructor(@InjectDb() private readonly db: Database) {}

  private async items(rows: (typeof submissions.$inferSelect)[]): Promise<QueueItem[]> {
    if (!rows.length) return [];
    const preps = await this.db
      .selectDistinctOn([preparations.submissionId])
      .from(preparations)
      .where(
        inArray(
          preparations.submissionId,
          rows.map((r) => r.id),
        ),
      )
      .orderBy(preparations.submissionId, desc(preparations.version));
    const bySubmission = new Map(preps.map((p) => [p.submissionId, p]));
    return rows.map((s) => {
      const p = bySubmission.get(s.id);
      return {
        id: s.id,
        ref: `TCI-${s.number}`,
        insuredName: s.insuredName,
        brokerName: s.brokerName,
        subject: s.subject,
        status: s.status,
        receivedAt: s.receivedAt.toISOString(),
        assignedRole: s.assignedRole,
        headline: s.headline,
        recommendation: p?.recommendation ?? null,
        indicativePremium: p?.indicativePremium ?? null,
        requiredRole: p?.requiredRole ?? null,
      };
    });
  }

  /** Files already in approval come first, then complete ones, oldest first. */
  async queue(): Promise<QueueView> {
    const rows = await this.db
      .select()
      .from(submissions)
      .where(notInArray(submissions.status, [SubmissionStatus.quoted, SubmissionStatus.declined]))
      .orderBy(
        sql`case ${submissions.status} when 'in_approval' then 0 when 'ready' then 1 else 2 end`,
        asc(submissions.receivedAt),
      )
      .limit(300);
    const [stats] = await this.db
      .select({
        firstResponseSeconds: sql<
          number | null
        >`percentile_cont(0.5) within group (order by extract(epoch from ${submissions.firstResponseAt} - ${submissions.receivedAt}))`.mapWith(
          (v) => (v === null ? null : Number(v)),
        ),
        decided:
          sql<number>`count(*) filter (where ${submissions.status} in ('quoted', 'declined'))`.mapWith(
            Number,
          ),
      })
      .from(submissions);
    const [agreement] = await this.db
      .select({
        n: count(),
        agreed: sql<number>`count(*) filter (where ${decisions.agreed})`.mapWith(Number),
      })
      .from(decisions);
    return {
      items: await this.items(rows),
      stats: { ...stats!, decisions: agreement!.n, agreed: agreement!.agreed },
    };
  }

  async search(q: string) {
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = await this.db
      .select()
      .from(submissions)
      .where(
        q
          ? or(
              ilike(submissions.insuredName, like),
              ilike(submissions.brokerName, like),
              sql`'TCI-' || ${submissions.number} ilike ${like}`,
            )
          : undefined,
      )
      .orderBy(desc(submissions.receivedAt))
      .limit(100);
    return this.items(rows);
  }

  async detail(id: string): Promise<SubmissionDetail> {
    const [s] = await this.db.select().from(submissions).where(eq(submissions.id, id));
    if (!s) throw new NotFoundException('There is no such submission.');
    const [item] = await this.items([s]);
    const [prep] = await this.db
      .select()
      .from(preparations)
      .where(eq(preparations.submissionId, id))
      .orderBy(desc(preparations.version))
      .limit(1);
    const docs = await this.db
      .select()
      .from(documents)
      .where(eq(documents.submissionId, id))
      .orderBy(asc(documents.createdAt));
    const mail = await this.db
      .select()
      .from(messages)
      .where(eq(messages.submissionId, id))
      .orderBy(asc(messages.createdAt));
    const made = await this.db
      .select({ d: decisions, name: people.name, version: preparations.version })
      .from(decisions)
      .innerJoin(people, eq(people.id, decisions.userId))
      .innerJoin(preparations, eq(preparations.id, decisions.preparationId))
      .where(eq(decisions.submissionId, id))
      .orderBy(asc(decisions.createdAt));
    const events = await this.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.submissionId, id))
      .orderBy(asc(auditEvents.seq));
    const [policy] = await this.db
      .select()
      .from(policyRecords)
      .where(eq(policyRecords.submissionId, id));
    return {
      ...item!,
      brokerEmail: s.brokerEmail,
      failure: s.failure,
      preparation: prep ? iso(prep) : null,
      documents: docs.map(iso),
      messages: mail.map(iso),
      decisions: made.map(({ d, name, version }) => ({
        ...iso(d),
        userName: name,
        preparationVersion: version,
      })),
      events: events.map((e) => ({
        seq: e.seq,
        at: e.at.toISOString(),
        actor: e.actor,
        actorType: e.actorType,
        action: e.action,
        detail: e.detail,
      })),
      policyRecord: policy?.payload ?? null,
      sampleReply:
        s.status === SubmissionStatus.needs_info &&
        !docs.some((d) => d.kind === DocumentKind.reply) &&
        !!SAMPLES.find((x) => x.id === s.sampleId)?.reply,
    };
  }

  /** Everything behind one submission, for a regulator or internal audit. */
  async fullRecord(id: string) {
    const detail = await this.detail(id);
    const [versions, runs, fixes, events] = await Promise.all([
      this.db
        .select()
        .from(preparations)
        .where(eq(preparations.submissionId, id))
        .orderBy(asc(preparations.version)),
      this.db
        .select()
        .from(agentRuns)
        .where(eq(agentRuns.submissionId, id))
        .orderBy(asc(agentRuns.startedAt)),
      this.db
        .select()
        .from(corrections)
        .where(eq(corrections.submissionId, id))
        .orderBy(asc(corrections.createdAt)),
      this.db
        .select()
        .from(auditEvents)
        .where(eq(auditEvents.submissionId, id))
        .orderBy(asc(auditEvents.seq)),
    ]);
    return {
      ...detail,
      exportedAt: new Date().toISOString(),
      allPreparations: versions,
      agentRuns: runs,
      corrections: fixes,
      events,
    };
  }
}
