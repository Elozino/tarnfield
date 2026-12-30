import { Component, type ReactNode } from 'react';
import { Link, useLocation, useMatch } from 'react-router';
import { ApiError } from '@/lib/api';
import { useOnline } from '@/lib/online';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './buttons';
import { Page } from './frame';

/** Fit for a person to read. A bug’s own words are for the console. */
const UNEXPECTED =
  'Something on this page broke. Reload it to carry on. Nothing you saved is lost.';

function QueueLink({ className }: { className: string }) {
  if (useMatch('/')) return null;
  return (
    <Link to="/" className={className}>
      Go to the queue
    </Link>
  );
}

/** A whole page that could not open: what happened, and the way on from it. */
export function PageFailure({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const isKnown = error instanceof ApiError;
  const isRefusal = isKnown && error.isRefusal;
  return (
    <Page title={isRefusal ? 'We could not open this page' : 'This page did not load'}>
      <div role="alert">
        <p className="mb-6 text-lg text-soft">{isKnown ? error.message : UNEXPECTED}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        {!isRefusal && (
          <button className={PRIMARY_BUTTON} onClick={onRetry ?? (() => location.reload())}>
            {onRetry ? 'Try again' : 'Reload the page'}
          </button>
        )}
        <QueueLink className={isRefusal ? PRIMARY_BUTTON : SECONDARY_BUTTON} />
      </div>
    </Page>
  );
}

/** Keeps a bug in one page from blanking the whole app. */
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null };
  static getDerivedStateFromError(thrown: unknown) {
    return { error: thrown instanceof Error ? thrown : new Error(String(thrown)) };
  }
  override render() {
    return this.state.error ? <PageFailure error={this.state.error} /> : this.props.children;
  }
}
/** Starts afresh on every page, so moving on leaves the failure behind. */
export const CrashGuard = ({ children }: { children: ReactNode }) => (
  <Boundary key={useLocation().pathname}>{children}</Boundary>
);

/** Stays in the page, so a screen reader hears it when it fills. */
export const OfflineBar = () => (
  <output className="fixed inset-x-0 bottom-0 z-10 block bg-ink px-4 text-center text-ground">
    {!useOnline() && (
      <span className="block py-3">
        You are offline. What you see may be out of date. It will update when you are back.
      </span>
    )}
  </output>
);
