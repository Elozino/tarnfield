import { type DecidingRole, DecidingRoleSchema, Role } from './schemas/people.js';
import type { Rules } from './schemas/rules.js';

export const ROLE_LABEL: Record<Role, string> = {
  assistant: 'Underwriting assistant',
  compliance: 'Compliance',
  underwriter: 'Underwriter',
  senior: 'Senior underwriter',
  cuo: 'Chief Underwriting Officer',
};

/** A higher level can do what a lower one can. 0 means the role never decides. */
export const LEVEL: Record<Role, number> = {
  assistant: 0,
  compliance: 0,
  underwriter: 1,
  senior: 2,
  cuo: 3,
};

export const isDecidingRole = (role: Role): role is DecidingRole => LEVEL[role] > 0;

export const rolesAbove = (role: Role): DecidingRole[] =>
  DecidingRoleSchema.options.filter((other) => LEVEL[other] > LEVEL[role]);

const higherOf = (a: DecidingRole, b: DecidingRole): DecidingRole => (LEVEL[a] >= LEVEL[b] ? a : b);

/** The lowest role that can quote a business worth this much. */
export function roleForValue(insuredValue: number, { insuredValueLimits }: Rules): DecidingRole {
  if (insuredValue <= insuredValueLimits.underwriter) return Role.underwriter;
  if (insuredValue <= insuredValueLimits.senior) return Role.senior;
  return Role.cuo;
}

/**
 * The lowest role that can quote this file: by its total insured value, and never an underwriter
 * when it is an exception to the appetite guide, however small it is.
 */
export function roleForQuote(
  { insuredValue, isException }: { insuredValue: number; isException: boolean },
  rules: Rules,
): DecidingRole {
  const byValue = roleForValue(insuredValue, rules);
  return isException ? higherOf(byValue, Role.senior) : byValue;
}
