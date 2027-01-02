import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActorType,
  type CheckScanInput,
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
  PreparationStep,
  ScalarFieldSchema,
  STEP_LABEL,
  SubmissionStatus,
} from '@tarnfield/shared';
import { eq } from 'drizzle-orm';
import { type Database, InjectDb, type Transaction } from '../database/database.module.js';
import {
  blockedFiles,
  corrections,
  documents,
  messages,
  scanTexts,
  submissions,
} from '../database/schema.js';
import { recordEvent } from '../audit/audit-log.js';
import { type Sample, SAMPLES, sampleUploads } from '../samples/samples.js';
import { documentsOf } from './document-text.js';
import { enqueue } from './job-queue.js';
import { openUploads } from './read-upload.js';

export interface IncomingFile {
  kind: DocumentKind;
  name: string;
  /** Empty for a scan, until an agent has copied out its words. */
  content: string;
  original: Buffer;
  mimeType: string;
}
/** A file that was not safe to open. We keep what it was called and why, never the file. */
export interface BlockedFile {
  name: string;
  threat: string;
  sha256: string;
}
/** An email as it reaches the shared inbox, with its files already read as text. */
export interface Incoming {
  brokerName: string;
  brokerEmail: string;
  subject: string;
  body: string;
  files: IncomingFile[];
  blocked: BlockedFile[];
  sampleId?: string;
}

@Injectable()
export class SubmissionsService {
  constructor(@InjectDb() private readonly db: Database) {}

  async receive(input: Incoming, actor: string): Promise<string> {
    return this.db.transaction(async (tx) => {
      const [submission] = await tx
        .insert(submissions)
        .values({
          brokerName: input.brokerName,
          brokerEmail: input.brokerEmail,
          subject: input.subject,
          insuredName: input.subject,
          sampleId: input.sampleId ?? null,
          headline: STEP_LABEL.read,
        })
        .returning();
      await this.addDocuments(
        tx,
        submission!.id,
        DocumentKind.email,
        'Email from the broker',
        input,
      );
      await recordEvent(tx, {
        submissionId: submission!.id,
        actorType: ActorType.system,
        actor,
        action: 'Submission received',
        detail: {
          from: input.brokerEmail,
          subject: input.subject,
          files: input.files.map((file) => file.name),
        },
      });
      await this.keepBlocked(tx, submission!.id, input.blocked);
      await enqueue(tx, submission!.id);
      return submission!.id;
    });
  }

  async receiveSample({ id, ...email }: Sample, actor: string) {
    const opened = await openUploads(await sampleUploads(id));
    return this.receive({ ...email, ...opened, sampleId: id }, actor);
  }

  private async addDocuments(
    tx: Transaction,
    submissionId: string,
    kind: DocumentKind,
    name: string,
    input: Pick<Incoming, 'body' | 'files' | 'blocked'>,
  ) {
    const start = Date.now();
    await tx.insert(documents).values(
      [{ kind, name, content: input.body, original: null, mimeType: null }, ...input.files].map(
        (file, i) => ({
          submissionId,
          kind: file.kind,
          name: file.name,
          content: file.content,
          original: file.original,
          mimeType: file.mimeType,
          // Of what was sent, so anyone can check the copy they were given.
          sha256: createHash('sha256')
            .update(file.original ?? file.content)
            .digest('hex'),
          createdAt: new Date(start + i),
        }),
      ),
    );
  }

  private async keepBlocked(tx: Transaction, submissionId: string, blocked: BlockedFile[]) {
    if (!blocked.length) return;
    // By the same clock as the documents, because the pipeline compares the two.
    const createdAt = new Date();
    await tx
      .insert(blockedFiles)
      .values(blocked.map((file) => ({ ...file, submissionId, createdAt })));
    for (const { name, threat, sha256 } of blocked) {
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.system,
        actor: 'File check',
        action: `Blocked a file: ${name}`,
        detail: { why: `It ${threat}. It was not opened or kept.`, sha256 },
      });
    }
  }

  /** The reply that comes with a sample, for whoever plays the broker. */
  async replyWithSample(submissionId: string, actor: string) {
    const [submission] = await this.db
      .select({ sampleId: submissions.sampleId })
      .from(submissions)
      .where(eq(submissions.id, submissionId));
    const body = SAMPLES.find(({ id }) => id === submission?.sampleId)?.reply;
    if (!body) throw new BadRequestException('There is no sample reply for this submission.');
    await this.reply(submissionId, { body, files: [], blocked: [] }, actor);
  }

  async reply(
    submissionId: string,
    content: Pick<Incoming, 'body' | 'files' | 'blocked'>,
    actor: string,
  ) {
    await this.db.transaction(async (tx) => {
      const submission = await this.lock(tx, submissionId);
      if (isClosed(submission.status)) throw new ConflictException('This submission is closed.');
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
        detail: { files: content.files.map((file) => file.name) },
      });
      await this.keepBlocked(tx, submissionId, content.blocked);
      await this.prepareAgain(tx, submissionId);
    });
  }

  /** An assistant or underwriter confirms or fixes values. The original document is never touched. */
  async correct(person: Person, submissionId: string, { items, reason }: CorrectFactsInput) {
    const clean = items.map(({ path, value }) => {
      const field = (path.startsWith('location:') ? path.split(':').at(-1) : path) as Field;
      const known = path.startsWith('location:')
        ? LocationFieldSchema.safeParse(field).success
        : ScalarFieldSchema.safeParse(field).success;
      const usable = known ? cleanValue(field, value) : null;
      if (usable === null)
        throw new BadRequestException(
          known
            ? `“${value}” is not a usable value for ${FIELD_LABEL[field].toLowerCase()}.`
            : 'That detail cannot be changed.',
        );
      return { path, value: usable };
    });
    await this.db.transaction(async (tx) => {
      const submission = await this.lock(tx, submissionId);
      if (isClosed(submission.status) || submission.status === SubmissionStatus.preparing)
        throw new ConflictException('This submission cannot be changed right now.');
      await tx
        .insert(corrections)
        .values(clean.map((item) => ({ ...item, submissionId, reason, userId: person.id })));
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.person,
        actor: person.name,
        action: 'Checked or corrected details',
        detail: { items: clean, reason },
      });
      await this.prepareAgain(tx, submissionId);
    });
  }

  /** Someone compared what the agent copied out of a scan with the scan, and fixed it if needed. */
  async checkScan(
    person: Person,
    submissionId: string,
    documentId: string,
    { text }: CheckScanInput,
  ) {
    await this.db.transaction(async (tx) => {
      const submission = await this.lock(tx, submissionId);
      if (isClosed(submission.status) || submission.status === SubmissionStatus.preparing)
        throw new ConflictException('This submission cannot be changed right now.');
      const files = await documentsOf(tx, submissionId);
      const scan = files.find((file) => file.id === documentId && file.scan);
      if (!scan) throw new NotFoundException('There is no such scan.');
      await tx.insert(scanTexts).values({ submissionId, documentId, text, checkedBy: person.id });
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.person,
        actor: person.name,
        action: `Checked a scan: ${scan.name}`,
        detail: { changed: text !== scan.content },
      });
      await this.prepareAgain(tx, submissionId);
    });
  }

  /** Nothing goes to a broker by itself: a person writes the email, or reads an agent’s and sends it. */
  async writeToBroker(person: Person, submissionId: string, email: EmailBrokerInput) {
    await this.db.transaction(async (tx) => {
      const submission = await this.lock(tx, submissionId);
      if (isClosed(submission.status) || submission.status === SubmissionStatus.preparing)
        throw new ConflictException(
          'You cannot write to the broker about this submission right now.',
        );
      await tx.insert(messages).values({
        submissionId,
        toEmail: submission.brokerEmail,
        ...email,
        author: person.name,
        status: MessageStatus.sent,
      });
      await tx
        .update(submissions)
        .set({
          status: SubmissionStatus.needs_info,
          headline: 'Waiting for the broker to reply',
          firstResponseAt: submission.firstResponseAt ?? new Date(),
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
      const submission = await this.lock(tx, submissionId);
      if (submission.status !== SubmissionStatus.failed)
        throw new ConflictException('Only a submission that failed can be tried again.');
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.person,
        actor: person.name,
        action: 'Asked the agents to try again',
      });
      await this.prepareAgain(tx, submissionId);
    });
  }

  private async lock(tx: Transaction, id: string) {
    const [submission] = await tx
      .select()
      .from(submissions)
      .where(eq(submissions.id, id))
      .for('update');
    if (!submission) throw new NotFoundException('There is no such submission.');
    return submission;
  }
  private async prepareAgain(tx: Transaction, submissionId: string) {
    await tx
      .update(submissions)
      .set({
        status: SubmissionStatus.preparing,
        step: PreparationStep.read,
        headline: STEP_LABEL.read,
        failure: null,
      })
      .where(eq(submissions.id, submissionId));
    await enqueue(tx, submissionId);
  }
}
