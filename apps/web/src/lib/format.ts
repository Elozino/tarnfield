import {
  Action,
  type Fact,
  MONEY_FIELDS,
  type SampleOutcome,
  ScalarField,
  SubmissionStatus,
} from '@tarnfield/shared';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const STATUS_LABEL: Record<SubmissionStatus, string> = {
  preparing: 'Being prepared',
  needs_check: 'Needs a person to check',
  needs_info: 'Waiting for the broker',
  ready: 'Ready to decide',
  in_approval: 'In approval',
  quoted: 'Quoted',
  declined: 'Declined',
  failed: 'Could not be prepared',
};
export const ACTION_LABEL: Record<Action, string> = {
  quote: 'Quote',
  decline: 'Decline',
  refer: 'Refer',
};
/** A sample can also lead to an email, or to a person, instead of a recommendation. */
export const OUTCOME_LABEL: Record<SampleOutcome, string> = {
  ...ACTION_LABEL,
  ask: 'Ask the broker',
  check: 'A person checks it',
};

export const usd = (amount: number | null | undefined) =>
  amount === null || amount === undefined
    ? 'Not known'
    : `$${Math.round(amount).toLocaleString('en-US')}`;

export const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** A calendar date, which is the same day in every time zone. */
export const day = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

export const shortDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  });

export const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

export function duration(seconds: number) {
  if (seconds < MINUTE) return 'under a minute';
  if (seconds < 90 * MINUTE) return plural(Math.round(seconds / MINUTE), 'minute');
  if (seconds < 36 * HOUR) return plural(Math.round(seconds / HOUR), 'hour');
  return plural(Math.round(seconds / DAY), 'day');
}
/** How long a file has been here. */
export function age(iso: string) {
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  return seconds < MINUTE ? 'just arrived' : `${duration(seconds)} old`;
}

/**
 * How often people went along with the agents. Not “matched”: a senior person who closes a file that
 * was recommended for referral counts too. Null before the first decision.
 */
export function agreement(agreed: number, decisions: number) {
  if (decisions === 0) return null;
  const advice = 'what the AI agents recommended';
  if (decisions === 1)
    return `Across the team, the one decision so far ${agreed ? 'followed' : 'went against'} ${advice}.`;
  let share = `${agreed} of ${decisions}`;
  if (agreed === 0) share = `none of the ${decisions}`;
  if (agreed === decisions) share = decisions === 2 ? 'both' : `all ${decisions}`;
  return `Across the team, ${share} decisions so far followed ${advice}.`;
}

export function factValue(fact: Fact) {
  if (MONEY_FIELDS.includes(fact.field)) return usd(Number(fact.value));
  return fact.field === ScalarField.effectiveDate ? day(fact.value) : fact.value;
}
