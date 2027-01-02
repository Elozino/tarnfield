import { useMutation } from '@tanstack/react-query';
import { can, Permission, type Person, ROLE_LABEL, type Session } from '@tarnfield/shared';
import { type ReactNode, useLayoutEffect } from 'react';
import { NavigationType, NavLink, useLocation, useNavigationType } from 'react-router';
import { api } from '@/lib/api';
import { TEXT_BUTTON } from './buttons';
import { Problem } from './frame';

const LINK = 'border-b-2 px-0.5 py-5 max-sm:py-3';
const linkClass = ({ isActive }: { isActive: boolean }) =>
  `${LINK} ${isActive ? 'border-accent' : 'border-transparent text-soft hover:text-ink'}`;

const Banner = ({ children }: { children: ReactNode }) => (
  <p className="mb-0 max-w-none bg-tint px-4 py-2.5 text-refer sm:px-8">{children}</p>
);

/** A new page opens at its top. Going back returns to where the reader was. */
function useStartAtTop() {
  const { pathname } = useLocation();
  const isGoingBack = useNavigationType() === NavigationType.Pop;
  useLayoutEffect(() => {
    if (!isGoingBack) window.scrollTo(0, 0);
  }, [pathname, isGoingBack]);
}

export function AppShell({
  person,
  scripted,
  aiReady,
  children,
}: Session & { person: Person; children: ReactNode }) {
  useStartAtTop();
  const signOut = useMutation({
    mutationFn: () => api.delete('session'),
    // A full reload, so nothing the last person saw stays in memory.
    onSuccess: () => location.assign('/'),
  });
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:bg-sheet focus:p-3"
      >
        Skip to the page
      </a>
      <header className="flex flex-wrap items-center gap-x-10 border-b border-rule bg-ground px-4 sm:px-8">
        <NavLink to="/" className="py-3 text-2xl tracking-[-0.03em]">
          Tarnfield
        </NavLink>
        <nav
          aria-label="Main"
          className="flex gap-6 text-base max-sm:order-3 max-sm:gap-4 max-sm:w-full"
        >
          <NavLink to="/" end className={linkClass}>
            Queue
          </NavLink>
          <NavLink to="/files" className={linkClass}>
            All files
          </NavLink>
          {can(person.role, Permission.workFiles) && (
            <NavLink to="/inbox" className={linkClass}>
              Inbox
            </NavLink>
          )}
          {can(person.role, Permission.seeRecords) && (
            <NavLink to="/records" className={linkClass}>
              Records
            </NavLink>
          )}
          <NavLink to="/rules" className={linkClass}>
            Guide
          </NavLink>
        </nav>
        <div className="flex items-center justify-between gap-3 ml-auto text-sm">
          <span>
            <strong className="max-sm:hidden">{person.name}</strong> {ROLE_LABEL[person.role]}
          </span>
          <button className={TEXT_BUTTON} onClick={() => signOut.mutate()}>
            Sign out
          </button>
        </div>
      </header>
      {scripted && (
        <Banner>
          Test mode. A fixed script is standing in for Claude, so what you see here is not AI
          output.
        </Banner>
      )}
      {!aiReady && (
        <Banner>No Claude API key is set, so new submissions cannot be prepared yet.</Banner>
      )}
      <Problem error={signOut.error} />
      <main id="main">{children}</main>
    </>
  );
}
