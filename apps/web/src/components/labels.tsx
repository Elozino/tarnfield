import { type SampleOutcome, SubmissionStatus } from '@tarnfield/shared';
import { OUTCOME_LABEL, STATUS_LABEL } from '@/lib/format';

const VERDICT: Record<SampleOutcome, string> = {
  ask: 'bg-desk text-ink-soft',
  check: 'bg-desk text-ink-soft',
  quote: 'bg-quote-tint text-quote',
  refer: 'bg-refer-tint text-refer',
  decline: 'bg-decline-tint text-decline',
};
const STATUS: Partial<Record<SubmissionStatus, string>> = {
  needs_check: 'text-refer',
  failed: 'text-refer',
  in_approval: 'text-refer',
  ready: 'text-quote',
  quoted: 'text-quote',
  declined: 'text-decline',
};

export const Verdict = ({ action }: { action: SampleOutcome }) => (
  <span className={`inline-block rounded-btn px-2 py-0.5 font-medium ${VERDICT[action]}`}>
    {OUTCOME_LABEL[action]}
  </span>
);
/** Pulses while an agent is at work. */
export const LiveDot = () => (
  <span className="inline-block size-2 rounded-full bg-accent motion-safe:animate-live" />
);

/** The broker has waited too long for us. */
export const LateText = () => <span className="font-medium text-refer">Waiting too long</span>;

export const StatusText = ({ status, after }: { status: SubmissionStatus; after?: string }) => (
  <span className={STATUS[status]}>
    {status === SubmissionStatus.preparing && (
      <span className="mr-2">
        <LiveDot />
      </span>
    )}
    {STATUS_LABEL[status]}
    {after}
  </span>
);
