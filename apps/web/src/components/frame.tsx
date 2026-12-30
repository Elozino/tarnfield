import type { ReactNode } from 'react';
import { TEXT_BUTTON } from './buttons';

/** For what has just arrived. `delay` counts places in a sequence. */
export const ARRIVES = 'motion-safe:animate-rise';
export const delay = (place: number) => ({ animationDelay: `calc(var(--stagger) * ${place})` });

/** A white sheet on the desk. */
export const SHEET = 'mb-4 rounded-card bg-sheet p-5 inset-ring inset-ring-rule sm:p-6';
export const LIST = 'divide-y divide-rule overflow-hidden rounded-card border border-rule bg-sheet';
export const BULLETS = 'list-disc space-y-1.5 pl-5';
/** Two columns that become one on a small screen. */
export const COLUMNS = 'grid grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-2';

export const Page = ({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children?: ReactNode;
}) => (
  <div className="mx-auto max-w-280 px-4 pt-10 pb-20 sm:px-6">
    <h1>{title}</h1>
    {lead && <p className="mb-6 text-lg text-soft">{lead}</p>}
    {children}
  </div>
);

export const Sheet = ({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) => (
  <section className={SHEET}>
    <div
      className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-3 ${aside ? 'mb-5' : 'mb-3'}`}
    >
      <h2 className="mb-0">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
);

/** Something needs attention: an error, or a rule that stops what was asked for. */
export const Notice = ({ children }: { children: ReactNode }) => (
  <p className="rounded-card bg-refer-tint px-3 py-2.5 text-refer" role="alert">
    {children}
  </p>
);
export const Problem = ({
  error,
  onRetry,
}: {
  error: Error | null | undefined;
  /** For something that did not load, where nothing else on the page would ask again. */
  onRetry?: () => unknown;
}) =>
  error ? (
    <Notice>
      {error.message}{' '}
      {onRetry && (
        <button type="button" className={TEXT_BUTTON} onClick={() => void onRetry()}>
          Try again
        </button>
      )}
    </Notice>
  ) : null;
