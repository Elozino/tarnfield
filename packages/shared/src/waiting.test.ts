import { describe, expect, it } from 'vitest';
import { SubmissionStatus, SubmissionStatusSchema } from './schemas/submission.js';
import { isWaitingForUs, lateFrom } from './waiting.js';

describe('lateFrom', () => {
  it.each([
    ['Monday to Wednesday', '2027-01-04T15:00:00Z', '2027-01-06T15:00:00Z'],
    ['Thursday to Monday, over the weekend', '2027-01-07T15:00:00Z', '2027-01-11T15:00:00Z'],
    ['Friday to Tuesday', '2027-01-08T15:00:00Z', '2027-01-12T15:00:00Z'],
    ['Saturday, as if on Monday morning', '2027-01-09T15:00:00Z', '2027-01-13T00:00:00Z'],
    ['Sunday, the same', '2027-01-10T23:59:00Z', '2027-01-13T00:00:00Z'],
  ])('counts two working days: %s', (_, since, late) =>
    expect(lateFrom(new Date(since))).toEqual(new Date(late)),
  );
});

it('only counts a file that waits for us, not for the broker or the agents', () => {
  expect(SubmissionStatusSchema.options.filter(isWaitingForUs)).toEqual([
    SubmissionStatus.needs_check,
    SubmissionStatus.ready,
    SubmissionStatus.in_approval,
    SubmissionStatus.failed,
  ]);
});
