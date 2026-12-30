import { describe, expect, it } from 'vitest';
import { isDecidingRole } from './authority.js';
import { can, Permission, PERMISSIONS } from './permissions.js';
import { Role, RoleSchema } from './schemas/people.js';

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
  it('lets an assistant work on files without seeing the recommendation', () => {
    expect(can(Role.assistant, Permission.workFiles)).toBe(true);
    expect(can(Role.assistant, Permission.seeAdvice)).toBe(false);
  });
});
