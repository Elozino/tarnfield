import { z } from 'zod';
import { type Action, ActionSchema, type Check, type Finding } from './checks.js';
import { ReasonSchema } from './common.js';
import type { Gap, PreparedFacts } from './facts.js';
import type { Authority } from '../authority.js';
import type { Desk } from '../desks.js';
import { type DecidingRole, DecidingRoleSchema, type Role } from './people.js';

export const SubmissionStatusSchema = z.enum([
  'preparing',
  'needs_check',
  'needs_info',
  'ready',
  'in_approval',
  'quoted',
  'declined',
  'failed',
]);
export const SubmissionStatus = SubmissionStatusSchema.enum;
export type SubmissionStatus = z.infer<typeof SubmissionStatusSchema>;

/** Where the agents are with a submission that is being prepared. */
export const PreparationStep = {
  read: 'read',
  ask: 'ask',
  check: 'check',
  advise: 'advise',
} as const;
export type PreparationStep = (typeof PreparationStep)[keyof typeof PreparationStep];

export const STEP_LABEL: Record<PreparationStep, string> = {
  read: 'Reading agent reads the documents',
  ask: 'Broker agent drafts an email to the broker',
  check: 'Checking agent looks for problems',
  advise: 'Recommendation agent writes its advice',
};

/** The steps a file goes through, as far as we can tell: a missing detail ends it early. */
export const stepsThrough = (step: PreparationStep): PreparationStep[] =>
  step === PreparationStep.ask
    ? [PreparationStep.read, PreparationStep.ask]
    : [PreparationStep.read, PreparationStep.check, PreparationStep.advise];

const OPEN_FOR_DECISION: readonly SubmissionStatus[] = ['ready', 'in_approval'];
export const isOpenForDecision = (status: SubmissionStatus) => OPEN_FOR_DECISION.includes(status);
const CLOSED: readonly SubmissionStatus[] = ['quoted', 'declined'];
export const isClosed = (status: SubmissionStatus) => CLOSED.includes(status);

export const DocumentKindSchema = z.enum([
  'email',
  'reply',
  'application',
  'schedule',
  'claims',
  'other',
]);
export const DocumentKind = DocumentKindSchema.enum;
export type DocumentKind = z.infer<typeof DocumentKindSchema>;

/** An agent only ever drafts. A person reads the email, and sends it. */
export const MessageStatusSchema = z.enum(['draft', 'sent']);
export const MessageStatus = MessageStatusSchema.enum;
export type MessageStatus = z.infer<typeof MessageStatusSchema>;

export const ActorTypeSchema = z.enum(['person', 'agent', 'system']);
export const ActorType = ActorTypeSchema.enum;
export type ActorType = z.infer<typeof ActorTypeSchema>;

/* What the apps send. */

const text = (what: string, max: number) => z.string().trim().min(1, `Enter ${what}.`).max(max);

export const UploadSchema = z.object({
  /** On one line, because it is shown to people and to the agents. */
  name: z
    .string()
    .min(1)
    .max(120, 'Give the file a shorter name.')
    .transform((name) => name.replace(/[\s<>]+/g, ' ').trim()),
  kind: DocumentKindSchema.exclude(['email', 'reply']),
  base64: z.string().max(7_000_000),
});
export type Upload = z.infer<typeof UploadSchema>;
const uploads = z.array(UploadSchema).max(8, 'Send up to 8 files.').default([]);

export const CreateSubmissionSchema = z.object({
  brokerName: text('the broker’s firm', 200),
  brokerEmail: z.email('Enter the broker’s email address.'),
  subject: text('a subject', 300),
  body: text('the email', 50_000),
  files: uploads,
});
export type CreateSubmissionInput = z.infer<typeof CreateSubmissionSchema>;

export const AddReplySchema = z.object({ body: text('the reply', 50_000), files: uploads });
export type AddReplyInput = z.infer<typeof AddReplySchema>;

export const CorrectFactsSchema = z.object({
  items: z
    .array(z.object({ path: z.string().max(300), value: z.string().max(1000) }))
    .min(1, 'Change or confirm at least one value.')
    .max(60),
  reason: ReasonSchema,
});
export type CorrectFactsInput = z.infer<typeof CorrectFactsSchema>;

/** The words of a scan, once a person has compared them with it. */
export const CheckScanSchema = z.object({ text: text('the words in the scan', 200_000) });
export type CheckScanInput = z.infer<typeof CheckScanSchema>;

export const EmailBrokerSchema = z.object({
  subject: text('a subject', 300),
  body: text('a message', 10_000),
});
export type EmailBrokerInput = z.infer<typeof EmailBrokerSchema>;

/** `preparationId` is the version on screen: a decision on an older one is refused. */
export const DecideSchema = z.object({
  preparationId: z.uuid(),
  action: ActionSchema,
  premium: z.number().positive('Enter the annual premium.').max(1e9).optional(),
  referTo: DecidingRoleSchema.optional(),
  reason: ReasonSchema,
});
export type DecideInput = z.infer<typeof DecideSchema>;

/* What the API returns. */

export interface Reason {
  text: string;
  basis: string[];
}
export interface Preparation {
  id: string;
  version: number;
  createdAt: string;
  facts: PreparedFacts;
  gaps: Gap[];
  findings: Finding[];
  checks: Check[];
  agentRecommendation: Action | null;
  recommendation: Action | null;
  summary: string;
  reasons: Reason[];
  concerns: Reason[];
  insuredValue: number;
  requiredRole: DecidingRole | null;
  rulesVersion: number;
}
export interface DocumentView {
  id: string;
  kind: DocumentKind;
  name: string;
  content: string;
  /** Null for the text of an email, which is not a file. */
  mimeType: string | null;
  sha256: string;
  createdAt: string;
  /** Only for a scan: who compared its words with the scan, or null while nobody has. */
  scan: { checkedBy: string | null } | null;
}
export interface MessageView {
  id: string;
  toEmail: string;
  subject: string;
  body: string;
  author: string;
  status: MessageStatus;
  warning: string | null;
  createdAt: string;
}
export interface DecisionView {
  id: string;
  action: Action;
  premium: number | null;
  reason: string;
  userName: string;
  role: Role;
  agreed: boolean;
  referredTo: DecidingRole | null;
  preparationVersion: number;
  createdAt: string;
}
export interface EventView {
  seq: number;
  at: string;
  actor: string;
  actorType: ActorType;
  action: string;
  detail: Record<string, unknown>;
}
/** The Records page shows this many at most. A search finds older ones. */
export const MOST_ENTRIES = 200;
/** One thing that was done, on the Records page. */
export interface RecordEntry extends Omit<EventView, 'detail'> {
  /** The reason a person gave, or why something was refused. */
  why: string | null;
  /** Null for a change to the guide, which is about no file. */
  file: { id: string; ref: string; insuredName: string } | null;
}
export interface QueueItem {
  id: string;
  ref: string;
  insuredName: string;
  brokerName: string;
  subject: string;
  status: SubmissionStatus;
  receivedAt: string;
  /** The broker has waited too long for our next step. */
  isLate: boolean;
  assignedRole: DecidingRole;
  /** Who has the next step now. */
  desk: Desk;
  recommendation: Action | null;
  /** What the property is worth in total, which decides who can quote it. */
  insuredValue: number | null;
  requiredRole: DecidingRole | null;
  /** When the policy would start. */
  startDate: string | null;
  headline: string;
}
export interface SubmissionDetail extends QueueItem {
  /** Who can close it under today’s rules. Null until it is prepared, or for roles that do not decide. */
  authority: Authority | null;
  /** Only means something while the submission is being prepared. */
  step: PreparationStep;
  brokerEmail: string;
  preparation: Preparation | null;
  documents: DocumentView[];
  /** Not safe to open. `threat` follows the name: "contains a macro". */
  blockedFiles: { id: string; name: string; threat: string }[];
  messages: MessageView[];
  decisions: DecisionView[];
  events: EventView[];
  policyRecord: Record<string, unknown> | null;
  sampleReply: boolean;
  failure: string | null;
}

export interface QueueView {
  /** Only what this person’s role has to do next. */
  items: QueueItem[];
  /** Open files that are with someone else. */
  elsewhere: number;
  /** Only for roles that may see how the team is doing. */
  stats: {
    firstResponseSeconds: number | null;
    decided: number;
    decisions: number;
    agreed: number;
  } | null;
}

/** What a sample should lead to: a recommendation, an email to the broker, or a check by a person. */
export type SampleOutcome = Action | 'ask' | 'check';

export interface SampleView {
  id: string;
  company: string;
  shows: string;
  files: string[];
  /** The queue starts with it, so sending it in makes a second copy. */
  inQueue: boolean;
  /** What should happen and what last did, for roles that may see recommendations. */
  test: {
    expected: SampleOutcome;
    last: { outcome: SampleOutcome; seconds: number; at: string } | null;
  } | null;
}

export interface RecordCheck {
  ok: boolean;
  events: number;
  brokenAt: number | null;
}
