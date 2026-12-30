import { Inject, Injectable } from '@nestjs/common';
import { ActorType, MessageStatus, SubmissionStatus } from '@tarnfield/shared';
import { and, desc, eq } from 'drizzle-orm';
import { AGENT_NAMES, PROMPT_VERSION } from '../agents/agent-prompt.js';
import { MODEL_PROVIDER, type ModelProvider } from '../ai/model-provider.js';
import { recordEvent } from '../audit/audit-log.js';
import { type Database, InjectDb, type Transaction } from '../database/database.module.js';
import { jobs, messages, preparations, submissions } from '../database/schema.js';
import { JobStatus } from './job-queue.types.js';

type NewPreparation = Omit<typeof preparations.$inferInsert, 'submissionId' | 'version'>;

/** An email to the broker. `heldReason` says why a person has to read it before it goes. */
interface BrokerEmail {
  subject: string;
  body: string;
  heldReason: string | null;
}
/** What the agents ended up with, and where that leaves the submission. */
export interface Prepared {
  insuredName: string;
  status: SubmissionStatus;
  headline: string;
  preparation: NewPreparation;
  email?: BrokerEmail & { missing: string[] };
}

/** Saves what the agents prepared, as a new version. Older versions are never changed. */
@Injectable()
export class PreparationsService {
  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(MODEL_PROVIDER) private readonly model: ModelProvider,
  ) {}

  async save(submissionId: string, prepared: Prepared): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [submission] = await tx
        .select()
        .from(submissions)
        .where(eq(submissions.id, submissionId))
        .for('update');
      if (submission?.status !== SubmissionStatus.preparing) return;
      // A reply or a fix came in meanwhile. Its own run will produce the result instead.
      if (await this.hasNewerWork(tx, submissionId)) return;

      const { insuredName, status, headline, preparation, email } = prepared;
      const version = await this.nextVersion(tx, submissionId);
      await tx.insert(preparations).values({ ...preparation, submissionId, version });
      const brokerHeard = email && !email.heldReason;
      await tx
        .update(submissions)
        .set({
          status,
          headline,
          insuredName,
          failure: null,
          preparedAt: new Date(),
          ...(brokerHeard && { firstResponseAt: submission.firstResponseAt ?? new Date() }),
        })
        .where(eq(submissions.id, submissionId));
      await this.recordPreparation(tx, submissionId, version, prepared);
      if (email) await this.saveEmail(tx, submissionId, submission.brokerEmail, email);
    });
  }

  private async hasNewerWork(tx: Transaction, submissionId: string) {
    const queued = await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.submissionId, submissionId), eq(jobs.status, JobStatus.queued)))
      .limit(1);
    return queued.length > 0;
  }

  private async nextVersion(tx: Transaction, submissionId: string) {
    const [last] = await tx
      .select({ version: preparations.version })
      .from(preparations)
      .where(eq(preparations.submissionId, submissionId))
      .orderBy(desc(preparations.version))
      .limit(1);
    return (last?.version ?? 0) + 1;
  }

  private async recordPreparation(
    tx: Transaction,
    submissionId: string,
    version: number,
    { status, preparation }: Prepared,
  ) {
    const { recommendation, agentRecommendation, requiredRole, indicativePremium } = preparation;
    await recordEvent(tx, {
      submissionId,
      actorType: ActorType.agent,
      actor: recommendation ? AGENT_NAMES.analyst : AGENT_NAMES.reader,
      action: recommendation ? `Recommended ${recommendation}` : 'Read the documents',
      detail: {
        version,
        status,
        model: this.model.name,
        promptVersion: PROMPT_VERSION,
        rulesVersion: preparation.rulesVersion,
        ...(recommendation && {
          agentRecommendation,
          changedByRules: recommendation !== agentRecommendation,
          requiredRole,
          indicativePremium,
        }),
      },
    });
  }

  private async saveEmail(
    tx: Transaction,
    submissionId: string,
    toEmail: string,
    { subject, body, heldReason, missing }: NonNullable<Prepared['email']>,
  ) {
    await tx.insert(messages).values({
      submissionId,
      toEmail,
      subject,
      body,
      author: AGENT_NAMES.broker,
      status: heldReason ? MessageStatus.held : MessageStatus.sent,
      heldReason,
    });
    await recordEvent(tx, {
      submissionId,
      actorType: ActorType.agent,
      actor: AGENT_NAMES.broker,
      action: heldReason ? 'Email held for a person' : 'Asked the broker for missing details',
      detail: { missing, heldReason },
    });
  }
}
