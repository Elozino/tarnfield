import { Role } from './schemas/people.js';

/**
 * What each role can see and do, in one place. The server enforces it, the screens hide what is out
 * of reach, and the Guide page shows it. How much a role can approve is in `authority.ts`.
 */
export const Permission = {
  workFiles: 'workFiles',
  seeAdvice: 'seeAdvice',
  decide: 'decide',
  seeRecords: 'seeRecords',
  downloadRecords: 'downloadRecords',
  seeResults: 'seeResults',
  changeRules: 'changeRules',
} as const;
export type Permission = (typeof Permission)[keyof typeof Permission];

const { assistant, compliance, underwriter, senior, cuo } = Role;

export const PERMISSIONS: Record<Permission, { label: string; roles: readonly Role[] }> = {
  workFiles: {
    label: 'Add submissions, fix details and write to brokers',
    roles: [assistant, underwriter, senior, cuo],
  },
  // Assistants talk to brokers all day, so they are not shown a decision before it is made.
  seeAdvice: {
    label: 'See the recommendation and the checks',
    roles: [underwriter, senior, cuo, compliance],
  },
  decide: {
    label: 'Decide files, as set out under “Who decides”',
    roles: [underwriter, senior, cuo],
  },
  seeRecords: {
    label: 'Look up what was done, by whom and when',
    roles: [underwriter, senior, cuo, compliance],
  },
  downloadRecords: {
    label: 'Download the full record of a submission',
    roles: [senior, cuo, compliance],
  },
  seeResults: {
    label: 'See how the team is doing',
    roles: [senior, cuo, compliance],
  },
  changeRules: { label: 'Change the rules and limits', roles: [cuo] },
};

export const can = (role: Role, permission: Permission) =>
  PERMISSIONS[permission].roles.includes(role);
