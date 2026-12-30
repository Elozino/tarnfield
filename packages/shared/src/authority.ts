import { type DecidingRole, DecidingRoleSchema, Role } from './schemas/people.js';
import type { BusinessClass, Rules } from './schemas/rules.js';

export const ROLE_LABEL: Record<Role, string> = {
  assistant: 'Underwriting assistant',
  compliance: 'Compliance',
  underwriter: 'Underwriter',
  manager: 'Underwriting manager',
  cuo: 'Chief Underwriting Officer',
  board: 'Board',
};

/** A higher level can do what a lower one can. 0 means the role never decides. */
export const LEVEL: Record<Role, number> = {
  assistant: 0,
  compliance: 0,
  underwriter: 1,
  manager: 2,
  cuo: 3,
  board: 4,
};

export const isDecidingRole = (role: Role): role is DecidingRole => LEVEL[role] > 0;

/** Roles that can add submissions, fix details and write to brokers. */
export const canWorkFiles = (role: Role) => role !== Role.compliance && role !== Role.board;

export const rolesAbove = (role: Role): DecidingRole[] =>
  DecidingRoleSchema.options.filter((other) => LEVEL[other] > LEVEL[role]);

const higherOf = (a: DecidingRole, b: DecidingRole): DecidingRole => (LEVEL[a] >= LEVEL[b] ? a : b);

/** The lowest role that can approve a quote at this premium. */
export function roleForPremium(premium: number, rules: Rules): DecidingRole {
  const { underwriter, manager, cuo } = rules.premiumLimits;
  if (premium <= underwriter) return Role.underwriter;
  if (premium <= manager) return Role.manager;
  if (premium <= cuo) return Role.cuo;
  return Role.board;
}

/**
 * The lowest role that can approve this quote: the premium ladder, raised to at least a manager
 * when a referral rule fired or the property is worth more than the optional insured value limit.
 */
export function roleForQuote(
  input: { premium: number; insuredValue: number; mustRefer: boolean },
  rules: Rules,
): DecidingRole {
  const byPremium = roleForPremium(input.premium, rules);
  const overValue =
    rules.insuredValueLimit !== null && input.insuredValue > rules.insuredValueLimit;
  return input.mustRefer || overValue ? higherOf(byPremium, Role.manager) : byPremium;
}

export function indicativePremium(
  input: { classId: BusinessClass; insuredValue: number; revenue: number },
  rules: Rules,
): number {
  const rates = rules.classes.find(({ id }) => id === input.classId);
  if (!rates) throw new Error(`No rates for ${input.classId}`);
  const raw =
    (input.insuredValue / 100) * rates.propertyRatePer100 +
    (input.revenue / 1000) * rates.liabilityRatePer1000;
  return Math.round(raw / 100) * 100;
}
