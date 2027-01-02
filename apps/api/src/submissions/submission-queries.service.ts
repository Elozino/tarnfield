import { Injectable, NotFoundException } from '@nestjs/common';
import {
  authorityFor,
  can,
  deskOf,
  DocumentKind,
  guideResult,
  isWaitingForUs,
  lateFrom,
  Permission,
  type QueueItem,
  type QueueView,
  type RecordEntry,
  MOST_ENTRIES,
  type Role,
  roleToFollow,
  type Rules,
  type SubmissionDetail,
  SubmissionStatus,
} from '@tarnfield/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  max,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { type Database, InjectDb } from '../database/database.module.js';
import {
  agentRuns,
  auditEvents,
  blockedFiles,
  corrections,
  decisions,
  documents,
  messages,
  people,
  policyRecords,
  preparations,
  submissions,
} from '../database/schema.js';
import { RulesService } from '../rules/rules.service.js';
import { SAMPLES } from '../samples/samples.js';
import { documentsOf } from './document-text.js';
import { detailFor, rowFor } from './visible-to.js';

const iso = <T extends { createdAt: Date }>(row: T) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

/** What a broker writes: their first email, and any reply. */
const FROM_BROKER = [DocumentKind.email, DocumentKind.reply];
const MOST_ROWS = 1000;
const CLOSED = [SubmissionStatus.quoted, SubmissionStatus.declined];
const authorityOf = ({ insuredValue, checks }: typeof preparations.$inferSelect, rules: Rules) =>
  authorityFor({ insuredValue, guide: guideResult(checks) }, rules);

/** Everything the screens and the record read. Nothing here changes anything. */
@Injectable()
export class SubmissionQueriesService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly rules: RulesService,
  ) {}

  private async items(role: Role, rows: (typeof submissions.$inferSelect)[]): Promise<QueueItem[]> {
    if (!rows.length) return [];
    const latest = await this.db
      .selectDistinctOn([preparations.submissionId])
      .from(preparations)
      .where(
        inArray(
          preparations.submissionId,
          rows.map(({ id }) => id),
        ),
      )
      .orderBy(preparations.submissionId, desc(preparations.version));
    const late = await this.lateFiles(rows);
    // Under today's rules, which are the ones a decision is checked against.
    const { rules } = await this.rules.current();
    const bySubmission = new Map(
      latest.map((preparation) => [preparation.submissionId, preparation]),
    );
    return rows.map((submission) => {
      const preparation = bySubmission.get(submission.id);
      const authority = preparation && authorityOf(preparation, rules);
      const requiredRole =
        preparation?.recommendation && authority
          ? roleToFollow(preparation.recommendation, authority)
          : null;
      return rowFor(role, {
        id: submission.id,
        ref: `TCI-${submission.number}`,
        insuredName: submission.insuredName,
        brokerName: submission.brokerName,
        subject: submission.subject,
        status: submission.status,
        receivedAt: submission.receivedAt.toISOString(),
        isLate: late.has(submission.id),
        assignedRole: submission.assignedRole,
        desk: deskOf({ ...submission, requiredRole }),
        headline: submission.headline,
        recommendation: preparation?.recommendation ?? null,
        insuredValue: preparation?.insuredValue || null,
        startDate: preparation?.facts.scalars.effectiveDate?.value ?? null,
        requiredRole,
      });
    });
  }

  /** Files where the broker's last email has gone without our next step for too long. */
  private async lateFiles(rows: (typeof submissions.$inferSelect)[]): Promise<Set<string>> {
    const waiting = rows.filter(({ status }) => isWaitingForUs(status)).map(({ id }) => id);
    if (!waiting.length) return new Set();
    const lastEmails = await this.db
      .select({ id: documents.submissionId, at: max(documents.createdAt) })
      .from(documents)
      .where(and(inArray(documents.submissionId, waiting), inArray(documents.kind, FROM_BROKER)))
      .groupBy(documents.submissionId);
    const now = new Date();
    return new Set(lastEmails.flatMap(({ id, at }) => (at && lateFrom(at) <= now ? [id] : [])));
  }

  /** What this role has to do next: what someone referred first, then the rest, oldest first. */
  async queue(role: Role): Promise<QueueView> {
    const rows = await this.db
      .select()
      .from(submissions)
      .where(notInArray(submissions.status, CLOSED))
      .orderBy(
        sql`case ${submissions.status} when 'in_approval' then 0 when 'ready' then 1 else 2 end`,
        asc(submissions.receivedAt),
      )
      .limit(MOST_ROWS);
    const open = await this.items(role, rows);
    const items = open.filter(({ desk }) => desk === role);
    return {
      items,
      elsewhere: open.length - items.length,
      stats: can(role, Permission.seeResults) ? await this.results() : null,
    };
  }

  /** Every file, open or closed, with who has it. Oldest first. */
  async all(role: Role): Promise<QueueItem[]> {
    const rows = await this.db
      .select()
      .from(submissions)
      .orderBy(desc(submissions.receivedAt))
      .limit(MOST_ROWS);
    return this.items(role, rows.toReversed());
  }

  /** How the team is doing. */
  private async results(): Promise<QueueView['stats']> {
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
        decisions: count(),
        agreed: sql<number>`count(*) filter (where ${decisions.agreed})`.mapWith(Number),
      })
      .from(decisions);
    return { ...stats!, ...agreement! };
  }

  /** What was done, by whom and when, newest first. Where a file is now is in `all`. */
  async history(text: string): Promise<RecordEntry[]> {
    const like = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = await this.db
      .select({
        seq: auditEvents.seq,
        at: auditEvents.at,
        actor: auditEvents.actor,
        actorType: auditEvents.actorType,
        action: auditEvents.action,
        why: sql<
          string | null
        >`coalesce(${auditEvents.detail} ->> 'reason', ${auditEvents.detail} ->> 'why')`,
        fileId: submissions.id,
        number: submissions.number,
        insuredName: submissions.insuredName,
      })
      .from(auditEvents)
      .leftJoin(submissions, eq(submissions.id, auditEvents.submissionId))
      .where(
        text
          ? or(
              ilike(submissions.insuredName, like),
              ilike(submissions.brokerName, like),
              ilike(auditEvents.actor, like),
              sql`'TCI-' || ${submissions.number} ilike ${like}`,
            )
          : undefined,
      )
      .orderBy(desc(auditEvents.seq))
      .limit(MOST_ENTRIES);
    return rows.map(({ at, fileId, number, insuredName, ...entry }) => ({
      ...entry,
      at: at.toISOString(),
      file: fileId ? { id: fileId, ref: `TCI-${number}`, insuredName: insuredName! } : null,
    }));
  }

  async detail(id: string, role: Role): Promise<SubmissionDetail> {
    const [submission] = await this.db.select().from(submissions).where(eq(submissions.id, id));
    if (!submission) throw new NotFoundException('There is no such submission.');
    const [item] = await this.items(role, [submission]);
    const [prep] = await this.db
      .select()
      .from(preparations)
      .where(eq(preparations.submissionId, id))
      .orderBy(desc(preparations.version))
      .limit(1);
    const docs = await documentsOf(this.db, id);
    const blocked = await this.db
      .select()
      .from(blockedFiles)
      .where(eq(blockedFiles.submissionId, id))
      .orderBy(asc(blockedFiles.createdAt));
    const mail = await this.db
      .select()
      .from(messages)
      .where(eq(messages.submissionId, id))
      .orderBy(asc(messages.createdAt));
    const made = await this.db
      .select({ decision: decisions, name: people.name, version: preparations.version })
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
    const { rules } = await this.rules.current();
    return detailFor(role, {
      ...item!,
      authority: prep?.recommendation ? authorityOf(prep, rules) : null,
      brokerEmail: submission.brokerEmail,
      step: submission.step,
      failure: submission.failure,
      preparation: prep ? iso(prep) : null,
      documents: docs.map(iso),
      blockedFiles: blocked.map(({ id: fileId, name, threat }) => ({ id: fileId, name, threat })),
      messages: mail.map(iso),
      decisions: made.map(({ decision, name, version }) => ({
        ...iso(decision),
        userName: name,
        preparationVersion: version,
      })),
      events: events.map(({ seq, at, actor, actorType, action, detail }) => ({
        seq,
        at: at.toISOString(),
        actor,
        actorType,
        action,
        detail,
      })),
      policyRecord: policy?.payload ?? null,
      sampleReply:
        submission.status === SubmissionStatus.needs_info &&
        !docs.some(({ kind }) => kind === DocumentKind.reply) &&
        !!SAMPLES.find(({ id: sampleId }) => sampleId === submission.sampleId)?.reply,
    });
  }

  /** What the agents made of each sample the last time it was sent in, before anyone stepped in. */
  async lastSampleRuns() {
    const runs = await this.db
      .selectDistinctOn([submissions.sampleId], {
        sampleId: submissions.sampleId,
        receivedAt: submissions.receivedAt,
        preparedAt: preparations.createdAt,
        recommendation: preparations.recommendation,
        gaps: preparations.gaps,
      })
      .from(submissions)
      .innerJoin(
        preparations,
        and(eq(preparations.submissionId, submissions.id), eq(preparations.version, 1)),
      )
      .where(isNotNull(submissions.sampleId))
      .orderBy(submissions.sampleId, desc(submissions.receivedAt));
    return new Map(
      runs.map(({ sampleId, receivedAt, preparedAt, recommendation, gaps }) => [
        sampleId,
        {
          outcome: recommendation ?? (gaps.length ? ('ask' as const) : ('check' as const)),
          seconds: Math.round((preparedAt.getTime() - receivedAt.getTime()) / 1000),
          at: preparedAt.toISOString(),
        },
      ]),
    );
  }

  /** A file exactly as the broker sent it. */
  async originalFile(submissionId: string, documentId: string) {
    const [file] = await this.db
      .select({ name: documents.name, original: documents.original })
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.submissionId, submissionId)));
    if (!file?.original) throw new NotFoundException('There is no such file.');
    return { name: file.name, original: file.original };
  }

  /** Everything behind one submission, for a regulator or internal audit. */
  async fullRecord(id: string, role: Role) {
    const detail = await this.detail(id, role);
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
