import { type PreparationStep, STEP_LABEL, stepsThrough } from '@tarnfield/shared';
import { SHEET } from '../frame';
import { Tick } from '../icons';
import { LiveDot } from '../labels';
import { After } from '../loading';

/** Well past the usual time, but before the first automatic retry has run its course. */
const LONG_MS = 60_000;

/** What the agents have done, what one is doing now, and what is left. */
export function Progress({ step }: { step: PreparationStep }) {
  const steps = stepsThrough(step);
  const now = steps.indexOf(step);
  return (
    <section className={SHEET}>
      <h2>The agents are preparing this file</h2>
      <p className="text-soft">It usually takes about 20 seconds. This page updates by itself.</p>
      <ol className="mt-4 space-y-2.5" aria-live="polite">
        {steps.map((each, i) => (
          <li
            key={each}
            aria-current={i === now ? 'step' : undefined}
            className={`flex items-center gap-2 ${i > now ? 'text-soft' : ''}`}
          >
            <span className="grid w-5 place-items-center">
              {i < now && <Tick />}
              {i === now && <LiveDot />}
              {i > now && <span className="size-2 rounded-full bg-rule" />}
            </span>
            {STEP_LABEL[each]}
            {i < now && <span className="sr-only">, done</span>}
          </li>
        ))}
      </ol>
      <After ms={LONG_MS}>
        <p className="mt-4 mb-0 text-soft">
          This is taking longer than usual. If Claude is busy, the app tries again by itself. You
          can leave this page and come back.
        </p>
      </After>
    </section>
  );
}
