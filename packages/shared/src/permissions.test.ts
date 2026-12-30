import { describe, expect, it } from 'vitest';
import { isDecidingRole } from './authority.js';
import { can, canSeeFile, Permission, PERMISSIONS } from './permissions.js';
import { Role, RoleSchema } from './schemas/people.js';
import { SubmissionStatus } from './schemas/submission.js';

describe('permissions', () => {
  it('lets exactly the roles with an approval limit decide', () => {
    expect(PERMISSIONS.decide.roles.toSorted()).toEqual(
      RoleSchema.options.filter(isDecidingRole).toSorted(),
    );
  });
  it('never lets compliance change what it oversees', () => {
    for (const permission of [Permission.workFiles, Permission.decide, Permission.changeRules]) {
      expect(can(Role.compliance, permission), permission).toBe(false);
    }
  });
  it('shows the board only what was referred to it, and closed files', () => {
    const file = { assignedRole: Role.underwriter, status: SubmissionStatus.ready };
    expect(canSeeFile(Role.board, file)).toBe(false);
    expect(canSeeFile(Role.board, { ...file, assignedRole: Role.board })).toBe(true);
    expect(canSeeFile(Role.board, { ...file, status: SubmissionStatus.quoted })).toBe(true);
    expect(canSeeFile(Role.assistant, file)).toBe(true);
  });
});
