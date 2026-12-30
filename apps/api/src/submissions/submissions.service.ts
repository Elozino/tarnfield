import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActorType,
  cleanValue,
  type CorrectFactsInput,
  DocumentKind,
  type EmailBrokerInput,
  type Field,
  FIELD_LABEL,
  isClosed,
  LocationFieldSchema,
  MessageStatus,
  type Person,
  ScalarFieldSchema,
  SubmissionStatus,
} from '@tarnfield/shared';
import { eq } from 'drizzle-orm';
import { type Database, InjectDb, type Transaction } from '../database/database.module.js';
import { corrections, documents, messages, submissions } from '../database/schema.js';
import { recordEvent } from '../audit/audit-log.js';
import { type Sample, SAMPLES } from '../samples/samples.js';
import { enqueue } from './job-queue.js';
import { JobKind } from './job-queue.types.js';

export interface IncomingFile {
  kind: DocumentKind;
  name: string;
  content: string;
}
/** An email as it reaches the shared inbox, with its files already read as text. */
export interface Incoming {
  brokerName: string;
  brokerEmail: string;
  subject: string;
  body: string;
  files: IncomingFile[];
  sampleId?: string;
}

@Injectable()
export class SubmissionsService {
  constructor(@InjectDb() private readonly db: Database) {}

  async receive(input: Incoming, actor: string): Promise<string> {
    return this.db.transaction(async (tx) => {
      const [s] = await tx
        .insert(submissions)
        .values({
          brokerName: input.brokerName,
          brokerEmail: input.brokerEmail,
          subject: input.subject,
          insuredName: input.subject,
          sampleId: input.sampleId ?? null,
          headline: 'The agents are reading it',
        })
        .returning();
      await this.addDocuments(tx, s!.id, DocumentKind.email, 'Email from the broker', input);
      await recordEvent(tx, {
        submissionId: s!.id,
        actorType: ActorType.system,
        actor,
        action: 'Submission received',
        detail: {
          from: input.brokerEmail,
          subject: input.subject,
          files: input.files.map((f) => f.name),
        },
      });
      await enqueue(tx, s!.id, JobKind.read);
      return s!.id;
    });
  }

  receiveSample(sample: Sample, actor: string) {
    return this.receive({ ...sample, sampleId: sample.id }, actor);
  }

  private async addDocuments(
    tx: Transaction,
    submissionId: string,
    kind: DocumentKind,
    name: string,
    input: Pick<Incoming, 'body' | 'files'>,
  ) {
    const start = Date.now();
    await tx.insert(documents).values(
      [{ kind, name, content: input.body }, ...input.files].map((f, i) => ({
        submissionId,
        kind: f.kind,
        name: f.name,
        content: f.content,
        sha256: createHash('sha256').update(f.content).digest('hex'),
        createdAt: new Date(start + i),
      })),
    );
  }

  async reply(submissionId: string, input: Pick<Incoming, 'body' | 'files'> | null, actor: string) {
    await this.db.transaction(async (tx) => {
      const s = await this.lock(tx, submissionId);
      if (isClosed(s.status)) throw new ConflictException('This submission is closed.');
      const content = input ?? SAMPLES.find((x) => x.id === s.sampleId)?.reply;
      if (!content) throw new BadRequestException('There is no sample reply for this submission.');
      await this.addDocuments(
        tx,
        submissionId,
        DocumentKind.reply,
        'Reply from the broker',
        content,
      );
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.system,
        actor,
        action: 'Broker replied',
        detail: { files: content.files.map((f) => f.name) },
      });
      await this.prepareAgain(tx, submissionId, JobKind.read);
    });
  }

  /** An assistant or underwriter confirms or fixes values. The original document is never touched. */
  async correct(person: Person, submissionId: string, { items, reason }: CorrectFactsInput) {
    const clean = items.map(({ path, value }) => {
      const field = (path.startsWith('location:') ? path.split(':').at(-1) : path) as Field;
      const known = path.startsWith('location:')
        ? LocationFieldSchema.safeParse(field).success
        : ScalarFieldSchema.safeParse(field).success;
      const ok = known ? cleanValue(field, value) : null;
      if (ok === null)
        throw new BadRequestException(
          known
            ? `“${value}” is not a usable value for ${FIELD_LABEL[field].toLowerCase()}.`
            : 'That detail cannot be changed.',
        );
      return { path, value: ok };
    });
    await this.db.transaction(async (tx) => {
      const s = await this.lock(tx, submissionId);
      if (isClosed(s.status) || s.status === SubmissionStatus.preparing)
        throw new ConflictException('This submission cannot be changed right now.');
      await tx
        .insert(corrections)
        .values(clean.map((c) => ({ ...c, submissionId, reason, userId: person.id })));
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.person,
        actor: person.name,
        action: 'Checked or corrected details',
        detail: { items: clean, reason },
      });
      await this.prepareAgain(tx, submissionId, JobKind.assess);
    });
  }

  /** A person writes to the broker, or sends an agent's held email after reading it. */
  async writeToBroker(person: Person, submissionId: string, email: EmailBrokerInput) {
    await this.db.transaction(async (tx) => {
      const s = await this.lock(tx, submissionId);
      if (isClosed(s.status) || s.status === SubmissionStatus.preparing)
        throw new ConflictException(
          'You cannot write to the broker about this submission right now.',
        );
      await tx.insert(messages).values({
        submissionId,
        toEmail: s.brokerEmail,
        ...email,
        author: person.name,
        status: MessageStatus.sent,
      });
      await tx
        .update(submissions)
        .set({
          status: SubmissionStatus.needs_info,
          headline: 'Waiting for the broker to reply',
          firstResponseAt: s.firstResponseAt ?? new Date(),
        })
        .where(eq(submissions.id, submissionId));
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.person,
        actor: person.name,
        action: 'Wrote to the broker',
        detail: { subject: email.subject },
      });
    });
  }

  async retry(person: Person, submissionId: string) {
    await this.db.transaction(async (tx) => {
      const s = await this.lock(tx, submissionId);
      if (s.status !== SubmissionStatus.failed)
        throw new ConflictException('Only a submission that failed can be tried again.');
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.person,
        actor: person.name,
        action: 'Asked the agents to try again',
      });
      await this.prepareAgain(tx, submissionId, JobKind.read);
    });
  }

  private async lock(tx: Transaction, id: string) {
    const [s] = await tx.select().from(submissions).where(eq(submissions.id, id)).for('update');
    if (!s) throw new NotFoundException('There is no such submission.');
    return s;
  }
  private async prepareAgain(tx: Transaction, submissionId: string, kind: JobKind) {
    await tx
      .update(submissions)
      .set({
        status: SubmissionStatus.preparing,
        headline: 'The agents are reading it',
        failure: null,
      })
      .where(eq(submissions.id, submissionId));
    await enqueue(tx, submissionId, kind);
  }
}
