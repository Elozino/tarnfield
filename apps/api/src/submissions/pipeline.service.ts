import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ActorType,
  allFacts,
  assembleFacts,
  FactStatus,
  MessageStatus,
  Role,
  SubmissionStatus,
  boundRecommendation,
  type Check,
  type Correction,
  type Extraction,
  ExtractionSchema,
  type Finding,
  findGaps,
  indicativePremium,
  mustRefer,
  numberOf,
  type PreparedFacts,
  type Reason,
  roleForQuote,
  runChecks,
  totalInsuredValue,
} from '@tarnfield/shared';
import { and, asc, count, desc, eq, gte, ilike, ne } from 'drizzle-orm';
import { AGENT_NAMES, PROMPT_VERSION } from '../agents/agent-prompt.js';
import { emailProblem, writeBrokerEmail } from '../agents/broker.agent.js';
import { checkDocuments } from '../agents/checking.agent.js';
import { readDocuments } from '../agents/reading.agent.js';
import { recommend } from '../agents/recommendation.agent.js';
import {
  MODEL_PROVIDER,
  type ModelAnswer,
  ModelError,
  type ModelProvider,
} from '../ai/model-provider.js';
import type { Env } from '../config/env.js';
import { JobKind, JobStatus } from './job-queue.types.js';
import { type Database, InjectDb, type Transaction } from '../database/database.module.js';
import {
  agentRuns,
  corrections,
  documents,
  jobs,
  messages,
  people,
  preparations,
  submissions,
} from '../database/schema.js';
import { recordEvent } from '../audit/audit-log.js';
import { RulesService } from '../rules/rules.service.js';

type Submission = typeof submissions.$inferSelect;
const DAY_MS = 86_400_000;
type Outcome = Pick<Submission, 'status' | 'headline'>;

/**
 * Prepares a submission. Agents read, check, write and recommend; code decides what happens next.
 * Nothing here can quote, decline or refer: those exist only in DecisionsService, behind a person.
 */
@Injectable()
export class PipelineService {
  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(MODEL_PROVIDER) private readonly model: ModelProvider,
    private readonly config: ConfigService<Env, true>,
    private readonly rules: RulesService,
  ) {}

  async run(submissionId: string, kind: JobKind): Promise<void> {
    const [submission] = await this.db
      .select()
      .from(submissions)
      .where(eq(submissions.id, submissionId));
    if (!submission || submission.status !== SubmissionStatus.preparing) return;
    const docs = await this.db
      .select()
      .from(documents)
      .where(eq(documents.submissionId, submissionId))
      .orderBy(asc(documents.createdAt), asc(documents.id));
    const docIds = docs.map((d) => d.id);

    const extraction = await this.extraction(submissionId, kind, docs);
    const fixes = await this.corrections(submissionId);
    const facts = assembleFacts(
      extraction,
      docs.map((d) => ({ id: d.id, content: d.content, createdAt: d.createdAt.toISOString() })),
      fixes,
    );
    const gaps = findGaps(facts);
    const unproven = allFacts(facts).filter((f) => f.status === FactStatus.unproven);
    const { rules, version: rulesVersion } = await this.rules.current();
    const insuredValue = totalInsuredValue(facts);
    const insuredName = facts.scalars.insuredName?.value ?? submission.insuredName;
    const base = { submissionId, facts, gaps, insuredValue, rulesVersion };

    // A person looks before anything is sent or judged on a value nobody can find in the documents.
    if (unproven.length) {
      const headline = `${unproven.length} ${unproven.length === 1 ? 'value needs' : 'values need'} a person to check`;
      await this.save(
        submission,
        insuredName,
        { ...base, findings: [], checks: [], reasons: [], concerns: [] },
        { status: SubmissionStatus.needs_check, headline },
      );
      return;
    }

    if (gaps.length) {
      const email = await this.track(submissionId, AGENT_NAMES.broker, docIds, () =>
        writeBrokerEmail(this.model, { brokerName: submission.brokerName, insuredName, gaps }),
      );
      const heldReason = emailProblem(email.data, gaps);
      await this.save(
        submission,
        insuredName,
        { ...base, findings: [], checks: [], reasons: [], concerns: [] },
        heldReason
          ? {
              status: SubmissionStatus.needs_check,
              headline: 'The email to the broker needs a look before it goes',
            }
          : {
              status: SubmissionStatus.needs_info,
              headline: `Waiting for ${gaps.length} ${gaps.length === 1 ? 'detail' : 'details'} from the broker`,
            },
        async (tx) => {
          await tx.insert(messages).values({
            submissionId,
            toEmail: submission.brokerEmail,
            ...email.data,
            author: AGENT_NAMES.broker,
            status: heldReason ? MessageStatus.held : MessageStatus.sent,
            heldReason,
          });
          await recordEvent(tx, {
            submissionId,
            actorType: ActorType.agent,
            actor: AGENT_NAMES.broker,
            action: heldReason ? 'Email held for a person' : 'Asked the broker for missing details',
            detail: { missing: gaps.map((g) => g.label), heldReason },
          });
        },
        !heldReason,
      );
      return;
    }

    const checked = await this.track(submissionId, AGENT_NAMES.checker, docIds, () =>
      checkDocuments(this.model, docs, facts, (name) => this.findPrior(submissionId, name)),
    );
    const findings: Finding[] = checked.findings;
    const checks = runChecks(facts, findings, rules, new Date());
    const premium = indicativePremium(
      { classId: facts.classId, insuredValue, revenue: numberOf(facts.scalars.annualRevenue) ?? 0 },
      rules,
    );
    const advice = await this.track(submissionId, AGENT_NAMES.analyst, docIds, () =>
      recommend(this.model, { facts, checks, findings, insuredValue, indicativePremium: premium }),
    );
    const recommendation = boundRecommendation(advice.data.recommendation, checks);
    const requiredRole = roleForQuote(
      { premium, insuredValue, mustRefer: mustRefer(checks) },
      rules,
    );

    await this.save(
      submission,
      insuredName,
      {
        ...base,
        findings,
        checks,
        agentRecommendation: advice.data.recommendation,
        recommendation,
        summary: advice.data.summary,
        reasons: this.knownBasis(advice.data.reasons, facts, checks),
        concerns: this.knownBasis(advice.data.concerns, facts, checks),
        indicativePremium: premium,
        requiredRole,
      },
      {
        status:
          submission.assignedRole === Role.underwriter
            ? SubmissionStatus.ready
            : SubmissionStatus.in_approval,
        headline: advice.data.summary,
      },
    );
  }

  /** Drops references to facts or checks that do not exist, so every link on screen leads somewhere. */
  private knownBasis(reasons: Reason[], facts: PreparedFacts, checks: Check[]): Reason[] {
    const known = new Set([...allFacts(facts).map((f) => f.path), ...checks.map((c) => c.id)]);
    return reasons.map((r) => ({ ...r, basis: r.basis.filter((b) => known.has(b)) }));
  }

  /** Reads the documents, or reuses the last reading when only a person's fix has changed. */
  private async extraction(
    submissionId: string,
    kind: JobKind,
    docs: (typeof documents.$inferSelect)[],
  ): Promise<Extraction> {
    if (kind === JobKind.assess) {
      const [last] = await this.db
        .select()
        .from(agentRuns)
        .where(
          and(eq(agentRuns.submissionId, submissionId), eq(agentRuns.agent, AGENT_NAMES.reader)),
        )
        .orderBy(desc(agentRuns.startedAt))
        .limit(1);
      const parsed = ExtractionSchema.safeParse(last?.output);
      if (parsed.success && last?.documentIds.length === docs.length) return parsed.data;
    }
    return (
      await this.track(
        submissionId,
        AGENT_NAMES.reader,
        docs.map((d) => d.id),
        () => readDocuments(this.model, docs),
      )
    ).data;
  }

  private async corrections(submissionId: string): Promise<Correction[]> {
    const rows = await this.db
      .select({ c: corrections, name: people.name })
      .from(corrections)
      .innerJoin(people, eq(people.id, corrections.userId))
      .where(eq(corrections.submissionId, submissionId))
      .orderBy(asc(corrections.createdAt));
    return rows.map(({ c, name }) => ({
      path: c.path,
      value: c.value,
      userName: name,
      createdAt: c.createdAt.toISOString(),
    }));
  }

  private async findPrior(submissionId: string, name: string) {
    const rows = await this.db
      .select()
      .from(submissions)
      .where(
        and(
          ne(submissions.id, submissionId),
          ilike(submissions.insuredName, `%${name.replace(/[\\%_]/g, '\\$&')}%`),
        ),
      )
      .orderBy(desc(submissions.receivedAt))
      .limit(5);
    return rows.map((r) => ({
      ref: `TCI-${r.number}`,
      insuredName: r.insuredName,
      brokerName: r.brokerName,
      status: r.status,
      receivedAt: r.receivedAt.toISOString(),
    }));
  }

  /** Runs an agent and keeps what it did, including when it fails. */
  private async track<A extends ModelAnswer<unknown>>(
    submissionId: string,
    agent: string,
    documentIds: string[],
    ask: () => Promise<A>,
  ): Promise<A> {
    const since = new Date(Date.now() - DAY_MS);
    const [used] = await this.db
      .select({ n: count() })
      .from(agentRuns)
      .where(gte(agentRuns.startedAt, since));
    if ((used?.n ?? 0) >= this.config.get('AGENT_RUNS_PER_DAY', { infer: true }))
      throw new ModelError(
        'The daily limit on agent work has been reached. Try again tomorrow.',
        false,
      );
    const run = {
      submissionId,
      agent,
      documentIds,
      promptVersion: PROMPT_VERSION,
      startedAt: new Date(),
    };
    try {
      const answer = await ask();
      await this.db.insert(agentRuns).values({
        ...run,
        model: answer.model,
        output: answer.data,
        steps: answer.steps,
        ...answer.usage,
        finishedAt: new Date(),
      });
      return answer;
    } catch (error) {
      await this.db.insert(agentRuns).values({
        ...run,
        model: this.model.name,
        error: (error as Error).message,
        finishedAt: new Date(),
      });
      throw error;
    }
  }

  private async save(
    before: Submission,
    insuredName: string,
    prep: Omit<typeof preparations.$inferInsert, 'version'>,
    outcome: Outcome,
    also?: (tx: Transaction) => Promise<void>,
    brokerHeard = false,
  ) {
    await this.db.transaction(async (tx) => {
      const [now] = await tx
        .select()
        .from(submissions)
        .where(eq(submissions.id, before.id))
        .for('update');
      // Something newer is queued (a reply, a fix): let that run produce the result instead.
      const [newer] = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(and(eq(jobs.submissionId, before.id), eq(jobs.status, JobStatus.queued)))
        .limit(1);
      if (!now || now.status !== SubmissionStatus.preparing || newer) return;
      const [last] = await tx
        .select({ version: preparations.version })
        .from(preparations)
        .where(eq(preparations.submissionId, before.id))
        .orderBy(desc(preparations.version))
        .limit(1);
      const version = (last?.version ?? 0) + 1;
      await tx.insert(preparations).values({ ...prep, version });
      await tx
        .update(submissions)
        .set({
          ...outcome,
          insuredName,
          failure: null,
          preparedAt: new Date(),
          ...(brokerHeard && !now.firstResponseAt && { firstResponseAt: new Date() }),
        })
        .where(eq(submissions.id, before.id));
      await recordEvent(tx, {
        submissionId: before.id,
        actorType: ActorType.agent,
        actor: prep.recommendation ? AGENT_NAMES.analyst : AGENT_NAMES.reader,
        action: prep.recommendation ? `Recommended ${prep.recommendation}` : 'Read the documents',
        detail: {
          version,
          status: outcome.status,
          model: this.model.name,
          promptVersion: PROMPT_VERSION,
          rulesVersion: prep.rulesVersion,
          ...(prep.recommendation && {
            agentRecommendation: prep.agentRecommendation,
            changedByRules: prep.recommendation !== prep.agentRecommendation,
            requiredRole: prep.requiredRole,
            indicativePremium: prep.indicativePremium,
          }),
        },
      });
      await also?.(tx);
    });
  }
}
