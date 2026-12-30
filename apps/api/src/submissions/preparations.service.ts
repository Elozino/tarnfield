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

/** An email an agent wrote to the broker, for a person to read and send. */
interface Draft {
  subject: string;
  body: string;
  /** What our own rules found wrong with it, if anything. */
  warning: string | null;
  missing: string[];
}
/** What the agents ended up with, and where that leaves the submission. */
export interface Prepared {
  insuredName: string;
  status: SubmissionStatus;
  headline: string;
  preparation: NewPreparation;
  draft?: Draft;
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

      const { insuredName, status, headline, preparation, draft } = prepared;
      const version = await this.nextVersion(tx, submissionId);
      await tx.insert(preparations).values({ ...preparation, submissionId, version });
      await tx
        .update(submissions)
        .set({
          status,
          headline,
          insuredName,
          failure: null,
          preparedAt: new Date(),
        })
        .where(eq(submissions.id, submissionId));
      await this.recordPreparation(tx, submissionId, version, prepared);
      if (draft) await this.saveDraft(tx, submissionId, submission.brokerEmail, draft);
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
    const { recommendation, agentRecommendation, requiredRole, insuredValue } = preparation;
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
          insuredValue,
        }),
      },
    });
  }

  private async saveDraft(
    tx: Transaction,
    submissionId: string,
    toEmail: string,
    { subject, body, warning, missing }: Draft,
  ) {
    await tx.insert(messages).values({
      submissionId,
      toEmail,
      subject,
      body,
      author: AGENT_NAMES.broker,
      status: MessageStatus.draft,
      warning,
    });
    await recordEvent(tx, {
      submissionId,
      actorType: ActorType.agent,
      actor: AGENT_NAMES.broker,
      action: 'Drafted an email to the broker',
      detail: { missing, warning },
    });
  }
}
