import { SubmissionStatus } from './schemas/submission.js';

const DAY_MS = 86_400_000;
const SATURDAY = 6;
const SUNDAY = 0;

/** One day before the three working days that a first response takes on average today. */
export const LATE_AFTER_WORKING_DAYS = 2;

/** The next step is ours. In every other status the agents, the broker or nobody has to act. */
const WAITS_FOR_US: readonly SubmissionStatus[] = [
  SubmissionStatus.needs_check,
  SubmissionStatus.ready,
  SubmissionStatus.in_approval,
  SubmissionStatus.failed,
];
export const isWaitingForUs = (status: SubmissionStatus) => WAITS_FOR_US.includes(status);

const isWeekend = (time: number) => [SATURDAY, SUNDAY].includes(new Date(time).getUTCDay());
const nextMidnight = (time: number) => (Math.floor(time / DAY_MS) + 1) * DAY_MS;

/**
 * When a broker who wrote at `since` has waited too long. Weekends do not count, by UTC. Public
 * holidays do, because we do not know which ones Tarnfield keeps, so a warning can come early.
 */
export function lateFrom(since: Date): Date {
  let time = since.getTime();
  // What arrives at the weekend starts waiting when Monday does.
  while (isWeekend(time)) time = nextMidnight(time);
  for (let day = 0; day < LATE_AFTER_WORKING_DAYS; day++) {
    time += DAY_MS;
    while (isWeekend(time)) time += DAY_MS;
  }
  return new Date(time);
}
