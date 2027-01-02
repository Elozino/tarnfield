import { z } from 'zod';
import { LEVEL, ROLE_LABEL } from './authority.js';
import { can, Permission } from './permissions.js';
import { DecidingRoleSchema, type Role } from './schemas/people.js';
import { type QueueItem, SubmissionStatus } from './schemas/submission.js';

/** Who has the next step on a file. `deciders` is for those who may not see who can decide it. */
export const DeskSchema = z.enum([
  'assistant',
  ...DecidingRoleSchema.options,
  'deciders',
  'broker',
  'agents',
  'closed',
]);
export const Desk = DeskSchema.enum;
export type Desk = z.infer<typeof DeskSchema>;

export const DESK_LABEL: Record<Desk, string> = {
  assistant: ROLE_LABEL.assistant,
  underwriter: ROLE_LABEL.underwriter,
  senior: ROLE_LABEL.senior,
  cuo: ROLE_LABEL.cuo,
  deciders: 'Underwriters',
  broker: 'Broker',
  agents: 'Agents',
  closed: 'Closed',
};
export const withDesk = (desk: Desk) =>
  desk === Desk.closed
    ? DESK_LABEL.closed
    : `With the ${desk in ROLE_LABEL ? DESK_LABEL[desk] : DESK_LABEL[desk].toLowerCase()}`;

/** Where the status alone says who is next. */
const BY_STATUS: Partial<Record<SubmissionStatus, Desk>> = {
  preparing: Desk.agents,
  needs_check: Desk.assistant,
  failed: Desk.assistant,
  needs_info: Desk.broker,
  quoted: Desk.closed,
  declined: Desk.closed,
};

/**
 * Every file is on one desk, so nobody has to look for their own work in a shared list. A complete
 * file goes to the first person whose limit lets them decide it. This is not a referral, and it
 * decides nothing: once someone has referred a file, it is with whoever they chose.
 */
export function deskOf({
  status,
  assignedRole,
  requiredRole,
}: Pick<QueueItem, 'status' | 'assignedRole' | 'requiredRole'>): Desk {
  if (status !== SubmissionStatus.ready) return BY_STATUS[status] ?? assignedRole;
  return requiredRole && LEVEL[requiredRole] > LEVEL[assignedRole] ? requiredRole : assignedRole;
}

/** The desks someone in this role can tell apart, in the order a file passes them. */
export const desksSeenBy = (role: Role): Desk[] =>
  DeskSchema.options.filter((desk) =>
    can(role, Permission.seeAdvice)
      ? desk !== Desk.deciders
      : !DecidingRoleSchema.options.some((decider) => decider === desk),
  );
