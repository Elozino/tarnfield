import {
  type Action,
  type ActorType,
  type Check,
  type DecidingRole,
  type DocumentKind,
  type Finding,
  type Gap,
  type MessageStatus,
  type PreparedFacts,
  type Reason,
  PreparationStep,
  Role,
  type Rules,
  SubmissionStatus,
} from '@tarnfield/shared';
import { JobStatus } from '../submissions/job-queue.types.js';
import {
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

const id = () => uuid('id').primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true, precision: 3 });
const createdAt = () => at('created_at').notNull().defaultNow();

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

export const people = pgTable('people', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  role: text('role').$type<Role>().notNull(),
});

export const submissions = pgTable(
  'submissions',
  {
    id: id(),
    number: integer('number').generatedAlwaysAsIdentity({ startWith: 1001 }).notNull(),
    brokerName: text('broker_name').notNull(),
    brokerEmail: text('broker_email').notNull(),
    subject: text('subject').notNull(),
    insuredName: text('insured_name').notNull(),
    status: text('status').$type<SubmissionStatus>().notNull().default(SubmissionStatus.preparing),
    /** Who has the file now. Only a person's referral moves it up. */
    assignedRole: text('assigned_role').$type<DecidingRole>().notNull().default(Role.underwriter),
    step: text('step').$type<PreparationStep>().notNull().default(PreparationStep.read),
    headline: text('headline').notNull().default(''),
    failure: text('failure'),
    sampleId: text('sample_id'),
    receivedAt: at('received_at').notNull().defaultNow(),
    preparedAt: at('prepared_at'),
    firstResponseAt: at('first_response_at'),
  },
  (t) => [index('submissions_status').on(t.status, t.receivedAt)],
);

const submissionId = () =>
  uuid('submission_id')
    .notNull()
    .references(() => submissions.id);

/** Exactly what the broker sent. Never edited. */
export const documents = pgTable(
  'documents',
  {
    id: id(),
    submissionId: submissionId(),
    kind: text('kind').$type<DocumentKind>().notNull(),
    name: text('name').notNull(),
    /** The words in it, which the agents read. Empty for a scan: its words are in `scan_texts`. */
    content: text('content').notNull(),
    /** The file itself. Null for the text of an email. */
    original: bytea('original'),
    mimeType: text('mime_type'),
    sha256: text('sha256').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('documents_submission').on(t.submissionId)],
);

/**
 * The words in a scan. An agent copies them out, and then a person checks them against the scan.
 * Each is a row of its own, and the newest counts.
 */
export const scanTexts = pgTable(
  'scan_texts',
  {
    id: id(),
    submissionId: submissionId(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id),
    text: text('text').notNull(),
    /** Null for what the agent copied out. */
    checkedBy: text('checked_by').references(() => people.id),
    createdAt: createdAt(),
  },
  (t) => [index('scan_texts_submission').on(t.submissionId)],
);

/** Files that were not safe to open. Only their name and the reason are kept, never the file. */
export const blockedFiles = pgTable(
  'blocked_files',
  {
    id: id(),
    submissionId: submissionId(),
    name: text('name').notNull(),
    /** Follows the name: "contains a macro". */
    threat: text('threat').notNull(),
    sha256: text('sha256').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('blocked_files_submission').on(t.submissionId)],
);

/** One call to an agent: which model, which prompt, what it read and what it answered. */
export const agentRuns = pgTable(
  'agent_runs',
  {
    id: id(),
    submissionId: submissionId(),
    agent: text('agent').notNull(),
    model: text('model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    /** The same for the same question, so its answer can be used again. */
    requestHash: text('request_hash'),
    documentIds: jsonb('document_ids').$type<string[]>().notNull(),
    output: jsonb('output'),
    steps: jsonb('steps').$type<unknown[]>().notNull().default([]),
    error: text('error'),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    startedAt: at('started_at').notNull(),
    finishedAt: at('finished_at').notNull(),
  },
  (t) => [
    index('agent_runs_submission').on(t.submissionId),
    index('agent_runs_started').on(t.startedAt),
  ],
);

/** What the underwriter sees. Each change makes a new version, so a decision points at what was on screen. */
export const preparations = pgTable(
  'preparations',
  {
    id: id(),
    submissionId: submissionId(),
    version: integer('version').notNull(),
    facts: jsonb('facts').$type<PreparedFacts>().notNull(),
    gaps: jsonb('gaps').$type<Gap[]>().notNull(),
    findings: jsonb('findings').$type<Finding[]>().notNull(),
    checks: jsonb('checks').$type<Check[]>().notNull(),
    agentRecommendation: text('agent_recommendation').$type<Action>(),
    recommendation: text('recommendation').$type<Action>(),
    summary: text('summary').notNull().default(''),
    reasons: jsonb('reasons').$type<Reason[]>().notNull(),
    concerns: jsonb('concerns').$type<Reason[]>().notNull(),
    insuredValue: doublePrecision('insured_value').notNull(),
    requiredRole: text('required_role').$type<DecidingRole>(),
    rulesVersion: integer('rules_version').notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique('preparations_version').on(t.submissionId, t.version)],
);

/** A person's fix to a value, with the reason. */
export const corrections = pgTable(
  'corrections',
  {
    id: id(),
    submissionId: submissionId(),
    path: text('path').notNull(),
    value: text('value').notNull(),
    reason: text('reason').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => people.id),
    createdAt: createdAt(),
  },
  (t) => [index('corrections_submission').on(t.submissionId)],
);

export const messages = pgTable(
  'messages',
  {
    id: id(),
    submissionId: submissionId(),
    toEmail: text('to_email').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    author: text('author').notNull(),
    status: text('status').$type<MessageStatus>().notNull(),
    /** What our rules found wrong with an agent’s draft. */
    warning: text('warning'),
    createdAt: createdAt(),
  },
  (t) => [index('messages_submission').on(t.submissionId)],
);

export const decisions = pgTable(
  'decisions',
  {
    id: id(),
    submissionId: submissionId(),
    preparationId: uuid('preparation_id')
      .notNull()
      .references(() => preparations.id),
    userId: text('user_id')
      .notNull()
      .references(() => people.id),
    role: text('role').$type<Role>().notNull(),
    action: text('action').$type<Action>().notNull(),
    premium: doublePrecision('premium'),
    reason: text('reason').notNull(),
    agreed: boolean('agreed').notNull(),
    referredTo: text('referred_to').$type<DecidingRole>(),
    createdAt: createdAt(),
  },
  (t) => [
    index('decisions_submission').on(t.submissionId),
    // The database itself refuses a second final decision.
    uniqueIndex('decisions_one_final')
      .on(t.submissionId)
      .where(sql`action <> 'refer'`),
  ],
);

export const auditEvents = pgTable(
  'audit_events',
  {
    seq: integer('seq').primaryKey(),
    submissionId: uuid('submission_id').references(() => submissions.id),
    at: at('at').notNull(),
    actorType: text('actor_type').$type<ActorType>().notNull(),
    actor: text('actor').notNull(),
    action: text('action').notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>().notNull(),
    prevHash: text('prev_hash').notNull(),
    hash: text('hash').notNull(),
  },
  (t) => [index('audit_events_submission').on(t.submissionId)],
);

export const ruleVersions = pgTable('rule_versions', {
  version: integer('version').primaryKey(),
  rules: jsonb('rules').$type<Rules>().notNull(),
  reason: text('reason').notNull(),
  author: text('author').notNull(),
  createdAt: createdAt(),
});

/** Stand-in for Tarnfield's policy system. Written only when a person quotes or declines. */
export const policyRecords = pgTable('policy_records', {
  submissionId: submissionId().primaryKey(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
});

export const jobs = pgTable(
  'jobs',
  {
    id: id(),
    submissionId: submissionId(),
    status: text('status').$type<JobStatus>().notNull().default(JobStatus.queued),
    attempts: integer('attempts').notNull().default(0),
    runAfter: at('run_after').notNull().defaultNow(),
    lockedUntil: at('locked_until'),
    lastError: text('last_error'),
    createdAt: createdAt(),
  },
  (t) => [index('jobs_ready').on(t.status, t.runAfter)],
);
