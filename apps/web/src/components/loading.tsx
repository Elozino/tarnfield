import { type ReactNode, useEffect, useState } from 'react';
import { COLUMNS, LIST, SHEET } from './frame';

/**
 * Loading states. Each skeleton has the shape of what replaces it, so the page does not jump when
 * the content arrives.
 */

const SLOW_AFTER_MS = 5000;

/** A placeholder bar. Size it with `className`. */
const Bar = ({ className }: { className: string }) => (
  <span
    aria-hidden="true"
    className={`block max-w-full rounded-btn bg-rule motion-safe:animate-pulse ${className}`}
  />
);

const times = (count: number, draw: (place: number) => ReactNode) =>
  Array.from({ length: count }, (_, place) => draw(place));

/** Appears once something has taken long enough to look stuck. */
export function After({ ms, children }: { ms: number; children: ReactNode }) {
  const [isTime, setIsTime] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsTime(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return isTime ? children : null;
}
const SlowNote = () => (
  <After ms={SLOW_AFTER_MS}>
    <p className="mt-4 text-soft">Still loading. Your connection may be slow.</p>
  </After>
);

const Region = ({ className = '', children }: { className?: string; children: ReactNode }) => (
  <output aria-busy="true" className={`block ${className}`}>
    <span className="sr-only">Loading</span>
    {children}
  </output>
);

const PAGE = 'mx-auto max-w-280 px-4 pt-10 pb-20 sm:px-6';

const Lines = ({ count = 3 }: { count?: number }) => (
  <span className="block space-y-3">
    {times(count, (i) => (
      <Bar key={i} className={`h-4 ${i === count - 1 ? 'w-3/5' : 'w-full'}`} />
    ))}
  </span>
);

const Rows = ({ count }: { count: number }) => (
  <span className={`block ${LIST}`}>
    {times(count, (i) => (
      <span
        key={i}
        className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 px-5 py-4.5 sm:grid-cols-[minmax(180px,1.1fr)_2fr_auto]"
      >
        <span className="space-y-2.5">
          <Bar className="h-5 w-40" />
          <Bar className="h-3.5 w-28" />
        </span>
        <span className="max-sm:order-3 max-sm:col-span-2">
          <Lines count={2} />
        </span>
        <span className="grid min-w-36 justify-items-end gap-2.5">
          <Bar className="h-6 w-16" />
          <Bar className="h-3.5 w-24" />
        </span>
      </span>
    ))}
  </span>
);

/** Submissions in a list. */
export const RowsSkeleton = ({ count = 4 }: { count?: number }) => (
  <Region>
    <Rows count={count} />
    <SlowNote />
  </Region>
);

/** The sample emails, each with its button. */
export const SamplesSkeleton = () => (
  <Region>
    <span className={`block ${LIST}`}>
      {times(8, (i) => (
        <span key={i} className="flex items-center justify-between gap-4 px-5 py-4">
          <span className="grow space-y-2.5">
            <Bar className="h-4.5 w-56" />
            <Bar className="h-3.5 w-72" />
          </span>
          <Bar className="h-10 w-20 shrink-0" />
        </span>
      ))}
    </span>
    <SlowNote />
  </Region>
);

/** The people to sign in as. */
export const PeopleSkeleton = () => (
  <Region>
    <span className="block divide-y divide-rule">
      {times(7, (i) => (
        <span key={i} className="flex items-center gap-3 py-2">
          <Bar className="size-4.5 shrink-0 rounded-full" />
          <span className="space-y-2 py-0.75">
            <Bar className="h-4 w-28" />
            <Bar className="h-3 w-40" />
          </span>
        </span>
      ))}
    </span>
    <SlowNote />
  </Region>
);

/** Before we know who is here, so it promises no page in particular. */
export const AppSkeleton = () => (
  <Region className={PAGE}>
    <Bar className="mb-6 h-9 w-72" />
    <Bar className="h-4 w-96" />
    <SlowNote />
  </Region>
);

export const QueueSkeleton = () => (
  <Region className={PAGE}>
    <Bar className="mb-5 h-9 w-80" />
    <span className="mb-10 flex flex-wrap gap-x-8 gap-y-2">
      <Bar className="h-4 w-52" />
      <Bar className="h-4 w-20" />
    </span>
    <Bar className="mb-3 h-6 w-48" />
    <Bar className="mb-4 h-4 w-96" />
    <Rows count={5} />
    <SlowNote />
  </Region>
);

/** The file on the left and what the broker sent on the right. */
export const SubmissionSkeleton = () => (
  <Region className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[1.1fr_1fr]">
    <span className="block w-full max-w-200 justify-self-end px-4 pt-10 pb-16 sm:px-8">
      <Bar className="mb-4 h-9 w-72" />
      <Bar className="mb-3 h-4 w-96" />
      <Bar className="mb-7 h-4 w-40" />
      <span className={`block space-y-5 ${SHEET}`}>
        <Bar className="h-6 w-64" />
        <Lines count={3} />
        <Lines count={4} />
      </span>
      <span className={`block space-y-5 ${SHEET}`}>
        <Bar className="h-6 w-44" />
        <Lines count={3} />
        <Bar className="h-10 w-28" />
      </span>
      <SlowNote />
    </span>
    <span className="flex h-[70vh] flex-col bg-desk p-4 lg:h-screen lg:p-8">
      <span className="mb-3 flex h-10 items-center gap-5">
        <Bar className="h-4 w-16" />
        <Bar className="h-4 w-24" />
        <Bar className="h-4 w-20" />
      </span>
      <span className="grow space-y-8 overflow-hidden rounded-card border border-rule bg-sheet p-6">
        <Lines count={3} />
        <Lines count={5} />
        <Lines count={2} />
      </span>
    </span>
  </Region>
);

const Fields = ({ count }: { count: number }) => (
  <span className="block space-y-5">
    {times(count, (i) => (
      <span key={i} className="block space-y-2">
        <Bar className="h-4 w-52" />
        <Bar className="h-10 w-full" />
      </span>
    ))}
  </span>
);

export const RulesSkeleton = () => (
  <Region className={PAGE}>
    <Bar className="mb-5 h-9 w-32" />
    <Bar className="mb-8 h-5 w-120" />
    <span className={COLUMNS}>
      <span className="space-y-6">
        <Bar className="h-6 w-56" />
        <Fields count={6} />
      </span>
      <span className="space-y-6">
        <Bar className="h-6 w-64" />
        <span className="block divide-y divide-rule">
          {times(11, (i) => (
            <span key={i} className="grid grid-cols-2 items-center gap-6 py-3">
              <Bar className="h-4 w-40" />
              <Bar className="h-6 w-full" />
            </span>
          ))}
        </span>
      </span>
    </span>
    <SlowNote />
  </Region>
);

/** One line, such as the result of a check. */
export const LineSkeleton = () => (
  <Region className="mb-4">
    <Bar className="h-11.5 w-full" />
  </Region>
);
