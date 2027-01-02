import { Injectable } from '@nestjs/common';
import {
  allFacts,
  assembleFacts,
  authorityFor,
  boundRecommendation,
  type Check,
  type Correction,
  DocumentKind,
  FactStatus,
  findGaps,
  type Gap,
  guideResult,
  type PreparedFacts,
  PreparationStep,
  type Reason,
  Role,
  type Rules,
  roleToFollow,
  runChecks,
  STEP_LABEL,
  SubmissionStatus,
  totalInsuredValue,
} from '@tarnfield/shared';
import { and, asc, desc, eq, ilike, ne } from 'drizzle-orm';
import { emailProblem, writeBrokerEmail } from '../agents/broker.agent.js';
import { checkDocuments, type PriorSubmission } from '../agents/checking.agent.js';
import { readDocuments } from '../agents/reading.agent.js';
import { recommend } from '../agents/recommendation.agent.js';
import type { ModelProvider } from '../ai/model-provider.js';
import { type Database, InjectDb } from '../database/database.module.js';
import { blockedFiles, corrections, people, submissions } from '../database/schema.js';
import { RulesService } from '../rules/rules.service.js';
import type { DocumentText } from './document-text.js';
import { AgentRunsService } from './agent-runs.service.js';
import { type Prepared, PreparationsService } from './preparations.service.js';
import { ScansService } from './scans.service.js';

/** A submission once its documents have been read, on its way through the rest of the steps. */
interface OpenFile {
  submission: typeof submissions.$inferSelect;
  documents: DocumentText[];
  /** Records every answer it gives. */
  model: ModelProvider;
  rules: Rules;
  rulesVersion: number;
  facts: PreparedFacts;
  gaps: Gap[];
  insuredName: string;
  insuredValue: number;
}

const EMAILS: DocumentKind[] = [DocumentKind.email, DocumentKind.reply];

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/**
 * Prepares a submission. Agents read, check, write and recommend; code decides what happens next.
 * Nothing here can quote, decline or refer: those exist only in DecisionsService, behind a person.
 */
@Injectable()
export class PipelineService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly agentRuns: AgentRunsService,
    private readonly preparations: PreparationsService,
    private readonly scans: ScansService,
    private readonly rules: RulesService,
  ) {}

  async run(submissionId: string): Promise<void> {
    const [submission] = await this.db
      .select()
      .from(submissions)
      .where(eq(submissions.id, submissionId));
    if (submission?.status !== SubmissionStatus.preparing) return;

    const file = await this.read(submission);
    await this.preparations.save(submissionId, await this.nextStep(file));
  }

  private nextStep(file: OpenFile): Prepared | Promise<Prepared> {
    // What was copied out of a scan is only as good as the copy, so that is checked first.
    const scans = file.documents.filter(({ scan }) => scan && !scan.checkedBy);
    if (scans.length)
      return this.askPerson(file, counted(scans.length, 'scan needs', 'scans need'));
    const unproven = allFacts(file.facts).filter(({ status }) => status === FactStatus.unproven);
    // A person looks before anything is sent or judged on a value nobody can find in the documents.
    if (unproven.length)
      return this.askPerson(file, counted(unproven.length, 'value needs', 'values need'));
    if (file.gaps.length) return this.askBroker(file);
    return this.advise(file);
  }

  /** Step 1: an agent copies out any scan, another reads the documents, and code checks each value against them. */
  private async read(submission: OpenFile['submission']): Promise<OpenFile> {
    const files = await this.scans.readAll(submission.id);
    const model = this.agentRuns.modelFor({
      submissionId: submission.id,
      documentIds: files.map(({ id }) => id),
    });
    const reading = await readDocuments(model, files);
    const facts = assembleFacts(
      reading.data,
      files.map(({ id, content, createdAt }) => ({
        id,
        content,
        createdAt: createdAt.toISOString(),
      })),
      await this.corrections(submission.id),
    );
    const { rules, version: rulesVersion } = await this.rules.current();
    return {
      submission,
      documents: files,
      model,
      rules,
      rulesVersion,
      facts,
      gaps: [...(await this.filesToSendAgain(submission.id, files)), ...findGaps(facts)],
      insuredName: facts.scalars.insuredName?.value ?? submission.insuredName,
      insuredValue: totalInsuredValue(facts),
    };
  }

  /** Files we blocked, until the broker's next email answers the request for a clean copy. */
  private async filesToSendAgain(submissionId: string, files: DocumentText[]): Promise<Gap[]> {
    const blocked = await this.db
      .select()
      .from(blockedFiles)
      .where(eq(blockedFiles.submissionId, submissionId));
    const lastEmail = files.findLast(({ kind }) => EMAILS.includes(kind));
    return blocked
      .filter(({ createdAt }) => !lastEmail || createdAt >= lastEmail.createdAt)
      .map(({ id, name, threat }) => ({
        path: `file:${id}`,
        label: `A clean copy of ${name}, because the one we got ${threat}`,
      }));
  }

  /** Step 2, for a scan, or a value that is not in the documents: stop until a person has checked it. */
  private askPerson(file: OpenFile, what: string): Prepared {
    return {
      insuredName: file.insuredName,
      status: SubmissionStatus.needs_check,
      headline: `${what} a person to check`,
      preparation: withoutAdvice(file),
    };
  }

  /** Step 2, when something is missing: an agent drafts the email, and a person sends it. */
  private async askBroker(file: OpenFile): Promise<Prepared> {
    const { submission, insuredName, gaps, model } = file;
    await this.startStep(submission.id, PreparationStep.ask);
    const { data: email } = await writeBrokerEmail(model, {
      brokerName: submission.brokerName,
      insuredName,
      gaps,
    });
    return {
      insuredName,
      status: SubmissionStatus.needs_check,
      headline: `${counted(gaps.length, 'thing is', 'things are')} needed from the broker. The email is ready to approve`,
      preparation: withoutAdvice(file),
      draft: {
        ...email,
        warning: emailProblem(email, gaps),
        missing: gaps.map(({ label }) => label),
      },
    };
  }

  /** Steps 2 to 4, for a complete file: look for problems, apply the rules, then advise. */
  private async advise(file: OpenFile): Promise<Prepared> {
    const { submission, facts, insuredName, insuredValue, model, rules } = file;
    await this.startStep(submission.id, PreparationStep.check);
    const findings = await checkDocuments(model, file.documents, facts, (name) =>
      this.findPrior(submission.id, name),
    );
    const checks = runChecks(facts, findings, rules, new Date());
    await this.startStep(submission.id, PreparationStep.advise);
    const { data: advice } = await recommend(model, {
      facts,
      checks,
      findings,
      insuredValue,
    });
    const recommendation = boundRecommendation(advice.recommendation, checks);
    const authority = authorityFor({ insuredValue, guide: guideResult(checks) }, rules);
    const isNew = submission.assignedRole === Role.underwriter;
    return {
      insuredName,
      status: isNew ? SubmissionStatus.ready : SubmissionStatus.in_approval,
      headline: advice.summary,
      preparation: {
        ...withoutAdvice(file),
        findings,
        checks,
        agentRecommendation: advice.recommendation,
        recommendation,
        summary: advice.summary,
        reasons: withKnownBasis(advice.reasons, facts, checks),
        concerns: withKnownBasis(advice.concerns, facts, checks),
        requiredRole: roleToFollow(recommendation, authority),
      },
    };
  }

  /** Shows anyone watching what the agents are doing now. */
  private async startStep(submissionId: string, step: PreparationStep) {
    await this.db
      .update(submissions)
      .set({ step, headline: STEP_LABEL[step] })
      .where(
        and(eq(submissions.id, submissionId), eq(submissions.status, SubmissionStatus.preparing)),
      );
  }

  private async corrections(submissionId: string): Promise<Correction[]> {
    const rows = await this.db
      .select({
        path: corrections.path,
        value: corrections.value,
        createdAt: corrections.createdAt,
        userName: people.name,
      })
      .from(corrections)
      .innerJoin(people, eq(people.id, corrections.userId))
      .where(eq(corrections.submissionId, submissionId))
      .orderBy(asc(corrections.createdAt));
    return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  }

  /** Other submissions for a business of this name, for the checking agent to look up. */
  private async findPrior(submissionId: string, name: string): Promise<PriorSubmission[]> {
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
    return rows.map(({ number, insuredName, brokerName, status, receivedAt }) => ({
      ref: `TCI-${number}`,
      insuredName,
      brokerName,
      status,
      receivedAt: receivedAt.toISOString(),
    }));
  }
}

/** What is saved about a file that has not been judged yet. */
const withoutAdvice = ({ facts, gaps, insuredValue, rulesVersion }: OpenFile) => ({
  facts,
  gaps,
  insuredValue,
  rulesVersion,
  findings: [],
  checks: [],
  reasons: [],
  concerns: [],
});

/** Drops references to facts or checks that do not exist, so every link on screen leads somewhere. */
function withKnownBasis(reasons: Reason[], facts: PreparedFacts, checks: Check[]): Reason[] {
  const known = new Set([
    ...allFacts(facts).map(({ path }) => path),
    ...checks.map(({ id }) => id),
  ]);
  return reasons.map((reason) => ({
    ...reason,
    basis: reason.basis.filter((item) => known.has(item)),
  }));
}
