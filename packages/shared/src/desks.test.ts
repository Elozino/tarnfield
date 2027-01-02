import { describe, expect, it } from 'vitest';
import { Desk, deskOf, desksSeenBy, withDesk } from './desks.js';
import { Role } from './schemas/people.js';
import { SubmissionStatus } from './schemas/submission.js';

const { underwriter, senior, cuo } = Role;

describe('desks', () => {
  it.each([
    [SubmissionStatus.preparing, null, Desk.agents],
    [SubmissionStatus.needs_check, null, Desk.assistant],
    [SubmissionStatus.failed, null, Desk.assistant],
    [SubmissionStatus.needs_info, null, Desk.broker],
    [SubmissionStatus.ready, underwriter, Desk.underwriter],
    [SubmissionStatus.ready, senior, Desk.senior],
    [SubmissionStatus.ready, cuo, Desk.cuo],
    [SubmissionStatus.quoted, cuo, Desk.closed],
    [SubmissionStatus.declined, underwriter, Desk.closed],
  ])('puts a file that is %s and needs %s with %s', (status, requiredRole, desk) => {
    expect(deskOf({ status, requiredRole, assignedRole: underwriter })).toBe(desk);
  });
  it('leaves a referred file with whoever it was referred to', () => {
    const referred = { status: SubmissionStatus.in_approval, requiredRole: cuo };
    expect(deskOf({ ...referred, assignedRole: senior })).toBe(Desk.senior);
  });
  it('does not tell an assistant who has to decide', () => {
    expect(desksSeenBy(Role.assistant)).toEqual([
      Desk.assistant,
      Desk.deciders,
      Desk.broker,
      Desk.agents,
      Desk.closed,
    ]);
    expect(desksSeenBy(Role.compliance)).not.toContain(Desk.deciders);
  });
  it('names a desk in a sentence', () => {
    expect(withDesk(Desk.cuo)).toBe('With the Chief Underwriting Officer');
    expect(withDesk(Desk.broker)).toBe('With the broker');
  });
});
