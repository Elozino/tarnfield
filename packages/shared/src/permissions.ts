import { isClosed, type SubmissionStatus } from './schemas/submission.js';
import { type DecidingRole, Role } from './schemas/people.js';

/**
 * What each role can see and do, in one place. The server enforces it, the screens hide what is out
 * of reach, and the Rules page shows it. How much a role can approve is in `authority.ts`.
 */
export const Permission = {
  workFiles: 'workFiles',
  seeAllFiles: 'seeAllFiles',
  seeAdvice: 'seeAdvice',
  decide: 'decide',
  seeRecords: 'seeRecords',
  downloadRecords: 'downloadRecords',
  seeResults: 'seeResults',
  changeRules: 'changeRules',
} as const;
export type Permission = (typeof Permission)[keyof typeof Permission];

const { assistant, compliance, underwriter, manager, cuo, board } = Role;

export const PERMISSIONS: Record<Permission, { label: string; roles: readonly Role[] }> = {
  workFiles: {
    label: 'Add submissions, fix details and write to brokers',
    roles: [assistant, underwriter, manager, cuo],
  },
  seeAllFiles: {
    label: 'See every open file',
    roles: [assistant, underwriter, manager, cuo, compliance],
  },
  // Assistants talk to brokers all day, so they are not shown a decision before it is made.
  seeAdvice: {
    label: 'See the recommendation, checks and premium',
    roles: [underwriter, manager, cuo, board, compliance],
  },
  decide: {
    label: 'Quote, decline or refer, up to their limit',
    roles: [underwriter, manager, cuo, board],
  },
  seeRecords: {
    label: 'Search past submissions',
    roles: [underwriter, manager, cuo, board, compliance],
  },
  downloadRecords: {
    label: 'Download the full record of a submission',
    roles: [manager, cuo, board, compliance],
  },
  seeResults: {
    label: 'See how the team is doing',
    roles: [manager, cuo, board, compliance],
  },
  changeRules: { label: 'Change the rules and limits', roles: [cuo] },
};

export const can = (role: Role, permission: Permission) =>
  PERMISSIONS[permission].roles.includes(role);

/** Without `seeAllFiles`, a role sees the files that are with it, and closed ones. */
export const canSeeFile = (
  role: Role,
  file: { assignedRole: DecidingRole; status: SubmissionStatus },
) => can(role, Permission.seeAllFiles) || file.assignedRole === role || isClosed(file.status);
