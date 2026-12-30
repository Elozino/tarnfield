import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Action,
  ActorType,
  type Authority,
  authorityFor,
  type DecideInput,
  type DecidingRole,
  followsAdvice,
  isDecidingRole,
  guideResult,
  isOpenForDecision,
  LEVEL,
  MessageStatus,
  NOTICE,
  type Person,
  ROLE_LABEL,
  SubmissionStatus,
} from '@tarnfield/shared';
import { desc, eq } from 'drizzle-orm';
import { recordEvent } from '../audit/audit-log.js';
import { type Database, InjectDb, type Transaction } from '../database/database.module.js';
import {
  decisions,
  messages,
  policyRecords,
  preparations,
  submissions,
} from '../database/schema.js';
import { RulesService } from '../rules/rules.service.js';
import { policyPayload } from './policy-payload.js';

type Submission = typeof submissions.$inferSelect;
type Preparation = typeof preparations.$inferSelect;

/** A decision that has passed every check and can be saved. */
interface Ruling {
  person: Person;
  role: DecidingRole;
  action: Action;
  reason: string;
  /** Only for a quote. */
  premium: number | null;
  /** Only for a referral. */
  referredTo: DecidingRole | null;
}

const STATUS_AFTER: Record<Action, SubmissionStatus> = {
  [Action.quote]: SubmissionStatus.quoted,
  [Action.decline]: SubmissionStatus.declined,
  [Action.refer]: SubmissionStatus.in_approval,
};
const eventFor = ({ action, referredTo }: Ruling) => {
  if (referredTo) return `Referred to the ${ROLE_LABEL[referredTo]}`;
  return action === Action.quote ? 'Decided to quote' : 'Declined';
};

/** Someone tried to decide more than their role allows. Unlike other refusals, it is recorded. */
class BeyondAuthority extends ForbiddenException {}

/** The only place a submission can be quoted, declined or referred, and it always takes a person. */
@Injectable()
export class DecisionsService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly rules: RulesService,
  ) {}

  async decide(person: Person, submissionId: string, input: DecideInput): Promise<void> {
    const { rules } = await this.rules.current();
    try {
      await this.db.transaction(async (tx) => {
        const submission = await this.lock(tx, submissionId);
        const role = this.roleToDecide(person, submission);
        const preparation = await this.preparationOnScreen(tx, submissionId, input.preparationId);
        const authority = authorityFor(
          { insuredValue: preparation.insuredValue, guide: guideResult(preparation.checks) },
          rules,
        );
        checkAuthority(input.action, role, authority);
        const ruling: Ruling = {
          person,
          role,
          action: input.action,
          reason: input.reason,
          premium: input.action === Action.quote ? premiumFor(input) : null,
          referredTo: input.action === Action.refer ? seniorFor(input, role) : null,
        };
        await this.save(tx, submission, preparation, ruling, authority);
      });
    } catch (error) {
      // The transaction above was undone, so the attempt needs one of its own.
      if (error instanceof BeyondAuthority) {
        await this.recordAttempt(person, submissionId, input, error.message);
      }
      throw error;
    }
  }

  private async lock(tx: Transaction, submissionId: string): Promise<Submission> {
    const [submission] = await tx
      .select()
      .from(submissions)
      .where(eq(submissions.id, submissionId))
      .for('update');
    if (!submission) throw new NotFoundException('There is no such submission.');
    return submission;
  }

  /** The person's role, once it is clear that they may decide this file now. */
  private roleToDecide({ role }: Person, submission: Submission): DecidingRole {
    if (!isDecidingRole(role)) {
      throw new BeyondAuthority(`${ROLE_LABEL[role]} cannot make decisions.`);
    }
    if (!isOpenForDecision(submission.status)) {
      throw new ConflictException('This submission is not waiting for a decision.');
    }
    if (LEVEL[role] < LEVEL[submission.assignedRole]) {
      throw new BeyondAuthority(`This file is with the ${ROLE_LABEL[submission.assignedRole]}.`);
    }
    return role;
  }

  /** The latest version, and only if it is the one the person was looking at. */
  private async preparationOnScreen(tx: Transaction, submissionId: string, idOnScreen: string) {
    const [latest] = await tx
      .select()
      .from(preparations)
      .where(eq(preparations.submissionId, submissionId))
      .orderBy(desc(preparations.version))
      .limit(1);
    if (!latest?.recommendation) {
      throw new ConflictException('This submission has not been prepared yet.');
    }
    if (latest.id !== idOnScreen) {
      throw new ConflictException(
        'This submission changed while you were reading it. Reload to see the latest version.',
      );
    }
    return latest;
  }

  private async save(
    tx: Transaction,
    submission: Submission,
    preparation: Preparation,
    ruling: Ruling,
    authority: Authority,
  ) {
    const { person, role, action, reason, premium, referredTo } = ruling;
    const { recommendation } = preparation;
    const agreed =
      recommendation !== null && followsAdvice({ action, role }, { recommendation, authority });

    await tx.insert(decisions).values({
      submissionId: submission.id,
      preparationId: preparation.id,
      userId: person.id,
      role,
      action,
      premium,
      reason,
      agreed,
      referredTo,
    });
    await tx
      .update(submissions)
      .set({
        status: STATUS_AFTER[action],
        firstResponseAt: submission.firstResponseAt ?? new Date(),
        ...(referredTo && { assignedRole: referredTo }),
      })
      .where(eq(submissions.id, submission.id));
    await tx.insert(messages).values({
      submissionId: submission.id,
      toEmail: submission.brokerEmail,
      ...NOTICE[action](submission.insuredName),
      author: person.name,
      status: MessageStatus.sent,
    });
    await recordEvent(tx, {
      submissionId: submission.id,
      actorType: ActorType.person,
      actor: person.name,
      action: eventFor(ruling),
      detail: {
        role: ROLE_LABEL[role],
        reason,
        premium,
        recommendation,
        agreed,
        preparationVersion: preparation.version,
        preparationId: preparation.id,
      },
    });
    if (action !== Action.refer) await this.sendToPolicySystem(tx, submission, preparation, ruling);
  }

  private async sendToPolicySystem(
    tx: Transaction,
    submission: Submission,
    preparation: Preparation,
    ruling: Ruling,
  ) {
    const payload = policyPayload(submission, preparation, ruling);
    await tx.insert(policyRecords).values({ submissionId: submission.id, payload });
    await recordEvent(tx, {
      submissionId: submission.id,
      actorType: ActorType.system,
      actor: 'Tarnfield',
      action: 'Sent to the policy system',
      detail: { decision: ruling.action, reference: payload.reference },
    });
  }

  private recordAttempt(person: Person, submissionId: string, input: DecideInput, why: string) {
    return this.db.transaction((tx) =>
      recordEvent(tx, {
        submissionId,
        actorType: ActorType.person,
        actor: person.name,
        action: `Blocked: tried to ${input.action}`,
        detail: { role: ROLE_LABEL[person.role], why },
      }),
    );
  }
}

/** Anyone who decides can pass a file up. Closing it, either way, takes enough authority. */
function checkAuthority(action: Action, role: DecidingRole, authority: Authority) {
  if (action === Action.refer || LEVEL[role] >= LEVEL[authority[action]]) return;
  const what = action === Action.quote ? 'quote' : 'decline';
  throw new BeyondAuthority(
    `This ${what} needs the ${ROLE_LABEL[authority[action]]}. Refer it instead.`,
  );
}

function premiumFor({ premium }: DecideInput): number {
  if (premium === undefined) throw new BadRequestException('Enter the annual premium.');
  return premium;
}

/** Who a file is referred to: always someone more senior. */
function seniorFor({ referTo }: DecideInput, role: DecidingRole): DecidingRole {
  if (!referTo) throw new BadRequestException('Choose who to refer it to.');
  if (LEVEL[referTo] <= LEVEL[role]) {
    throw new BadRequestException('Refer to someone more senior than you.');
  }
  return referTo;
}
