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
  type DecidingRole,
  type DecideInput,
  followsAdvice,
  isOpenForDecision,
  MessageStatus,
  SubmissionStatus,
  isDecidingRole,
  LEVEL,
  mustRefer,
  type Person,
  ROLE_LABEL,
  roleForQuote,
} from '@tarnfield/shared';
import { desc, eq } from 'drizzle-orm';
import { type Database, InjectDb, type Transaction } from '../database/database.module.js';
import {
  decisions,
  messages,
  policyRecords,
  preparations,
  submissions,
} from '../database/schema.js';
import { recordEvent } from '../audit/audit-log.js';
import { RulesService } from '../rules/rules.service.js';

const NOTICE: Record<Action, (name: string) => { subject: string; body: string }> = {
  quote: (n) => ({
    subject: `${n}: we would like to quote`,
    body: `Hello,\n\nThank you for sending ${n}. An underwriter has reviewed the submission and Tarnfield would like to offer terms. The quote will follow from our policy system.\n\nTarnfield submissions team`,
  }),
  decline: (n) => ({
    subject: `${n}: our decision`,
    body: `Hello,\n\nThank you for sending ${n}. An underwriter has reviewed the submission and Tarnfield is not able to offer terms this time. If you would like to know the reason, reply to this email and we will tell you.\n\nTarnfield submissions team`,
  }),
  refer: (n) => ({
    subject: `${n}: with a senior colleague`,
    body: `Hello,\n\nThank you for sending ${n}. We have what we need, and the submission is now with a more senior colleague for review. We will be in touch once they have decided.\n\nTarnfield submissions team`,
  }),
};

/** The only place a submission can be quoted, declined or referred, and it always takes a person. */
@Injectable()
export class DecisionsService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly rules: RulesService,
  ) {}

  async decide(person: Person, submissionId: string, input: DecideInput): Promise<void> {
    const { rules } = await this.rules.current();
    // A refusal has to be recorded, so it is returned from the transaction instead of thrown inside it.
    const refusal = await this.db.transaction(async (tx) => {
      const [s] = await tx
        .select()
        .from(submissions)
        .where(eq(submissions.id, submissionId))
        .for('update');
      if (!s) throw new NotFoundException('There is no such submission.');
      const refuse = async (message: string) => {
        await recordEvent(tx, {
          submissionId,
          actorType: ActorType.person,
          actor: person.name,
          action: `Blocked: tried to ${input.action}`,
          detail: { role: ROLE_LABEL[person.role], premium: input.premium ?? null, why: message },
        });
        return message;
      };
      const role = person.role;
      if (!isDecidingRole(role)) return refuse(`${ROLE_LABEL[role]} cannot make decisions.`);
      if (!isOpenForDecision(s.status))
        throw new ConflictException('This submission is not waiting for a decision.');
      if (LEVEL[role] < LEVEL[s.assignedRole])
        return refuse(`This file is with the ${ROLE_LABEL[s.assignedRole]}.`);

      const [prep] = await tx
        .select()
        .from(preparations)
        .where(eq(preparations.submissionId, submissionId))
        .orderBy(desc(preparations.version))
        .limit(1);
      if (!prep?.recommendation)
        throw new ConflictException('This submission has not been prepared yet.');
      if (prep.id !== input.preparationId)
        throw new ConflictException(
          'This submission changed while you were reading it. Reload to see the latest version.',
        );

      let referredTo: DecidingRole | null = null;
      if (input.action === Action.quote) {
        if (input.premium === undefined) throw new BadRequestException('Enter the annual premium.');
        const needed = roleForQuote(
          {
            premium: input.premium,
            insuredValue: prep.insuredValue,
            mustRefer: mustRefer(prep.checks),
          },
          rules,
        );
        if (LEVEL[role] < LEVEL[needed])
          return refuse(`This quote needs the ${ROLE_LABEL[needed]}. Refer it instead.`);
      }
      if (input.action === Action.refer) {
        if (!input.referTo) throw new BadRequestException('Choose who to refer it to.');
        if (LEVEL[input.referTo] <= LEVEL[role])
          throw new BadRequestException('Refer to someone more senior than you.');
        referredTo = input.referTo;
      }

      const premium = input.action === Action.quote ? input.premium! : null;
      const agreed = followsAdvice(
        { action: input.action, role },
        { recommendation: prep.recommendation, requiredRole: prep.requiredRole! },
      );
      await tx.insert(decisions).values({
        submissionId,
        preparationId: prep.id,
        userId: person.id,
        role,
        action: input.action,
        premium,
        reason: input.reason,
        agreed,
        referredTo,
      });
      await tx
        .update(submissions)
        .set({
          status:
            input.action === Action.quote
              ? SubmissionStatus.quoted
              : input.action === Action.decline
                ? SubmissionStatus.declined
                : SubmissionStatus.in_approval,
          ...(referredTo && { assignedRole: referredTo }),
          firstResponseAt: s.firstResponseAt ?? new Date(),
        })
        .where(eq(submissions.id, submissionId));
      const notice = NOTICE[input.action](s.insuredName);
      await tx.insert(messages).values({
        submissionId,
        toEmail: s.brokerEmail,
        ...notice,
        author: person.name,
        status: MessageStatus.sent,
      });
      await recordEvent(tx, {
        submissionId,
        actorType: ActorType.person,
        actor: person.name,
        action:
          input.action === Action.quote
            ? 'Decided to quote'
            : input.action === Action.decline
              ? 'Declined'
              : `Referred to the ${ROLE_LABEL[referredTo!]}`,
        detail: {
          role: ROLE_LABEL[role],
          reason: input.reason,
          premium,
          recommendation: prep.recommendation,
          agreed,
          preparationVersion: prep.version,
          preparationId: prep.id,
        },
      });
      if (input.action !== Action.refer)
        await this.sendToPolicySystem(tx, s, prep, person, input.action, premium);
      return null;
    });
    if (refusal) throw new ForbiddenException(refusal);
  }

  private async sendToPolicySystem(
    tx: Transaction,
    s: typeof submissions.$inferSelect,
    prep: typeof preparations.$inferSelect,
    person: Person,
    decision: string,
    premium: number | null,
  ) {
    const v = (k: 'insuredName' | 'businessDescription' | 'effectiveDate' | 'annualRevenue') =>
      prep.facts.scalars[k]?.value ?? null;
    const payload = {
      reference: `TCI-${s.number}`,
      insured: v('insuredName'),
      business: v('businessDescription'),
      startDate: v('effectiveDate'),
      annualRevenue: v('annualRevenue'),
      insuredValue: prep.insuredValue,
      claims: prep.facts.losses.length,
      broker: s.brokerName,
      locations: prep.facts.locations.map((l) => ({
        name: l.name,
        address: l.facts.address?.value,
        value: l.facts.insuredValue?.value,
        yearBuilt: l.facts.yearBuilt?.value,
      })),
      decision,
      premium,
      decidedBy: person.name,
    };
    await tx.insert(policyRecords).values({ submissionId: s.id, payload });
    await recordEvent(tx, {
      submissionId: s.id,
      actorType: ActorType.system,
      actor: 'Tarnfield',
      action: 'Sent to the policy system',
      detail: { decision, reference: payload.reference },
    });
  }
}
