import { Action } from './schemas/checks.js';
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

/** The lowest role whose limit covers a business worth this much. */
function roleForValue(insuredValue: number, { insuredValueLimits }: Rules): DecidingRole {
  if (insuredValue <= insuredValueLimits.underwriter) return Role.underwriter;
  if (insuredValue <= insuredValueLimits.senior) return Role.senior;
  return Role.cuo;
}

/** The lowest role that can close a file each way. Below it, a person can only pass the file up. */
export interface Authority {
  quote: DecidingRole;
  decline: DecidingRole;
}

/** How a file stands against the appetite guide as a whole. */
export const GuideResult = { fits: 'fits', refer: 'refer', decline: 'decline' } as const;
export type GuideResult = (typeof GuideResult)[keyof typeof GuideResult];

/**
 * Goes by total insured value: turning away a large customer is as big a decision as taking one.
 * A file with a reason to refer is never an underwriter's to close, however small it is. A business
 * the guide declines is not theirs to quote, but they can decline it, because the guide said no.
 */
export function authorityFor(
  { insuredValue, guide }: { insuredValue: number; guide: GuideResult },
  rules: Rules,
): Authority {
  const byValue = roleForValue(insuredValue, rules);
  const atLeastSenior = higherOf(byValue, Role.senior);
  return {
    quote: guide === GuideResult.fits ? byValue : atLeastSenior,
    decline: guide === GuideResult.refer ? atLeastSenior : byValue,
  };
}

/** Who can do what was recommended. A referral is there to be looked at by someone who could quote. */
export const roleToFollow = (recommendation: Action, authority: Authority): DecidingRole =>
  recommendation === Action.decline ? authority.decline : authority.quote;
