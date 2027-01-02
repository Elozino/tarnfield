import { useQuery } from '@tanstack/react-query';
import { can, Permission, type Person, type Session } from '@tarnfield/shared';
import type { ReactNode } from 'react';
import { Link, Route, Routes } from 'react-router';
import { AppShell } from './components/app-shell';
import { TEXT_LINK } from './components/buttons';
import { CrashGuard, OfflineBar, PageFailure } from './components/failure';
import { Page } from './components/frame';
import { AppSkeleton } from './components/loading';
import { sessionQuery } from './lib/queries';
import { ChecklistPage } from './routes/checklist';
import { FilesPage } from './routes/files';
import { InboxPage } from './routes/inbox';
import { QueuePage } from './routes/queue';
import { RecordsPage } from './routes/records';
import { RulesPage } from './routes/rules';
import { SignInPage } from './routes/sign-in';
import { SubmissionPage } from './routes/submission';

const NotFound = () => (
  <Page title="That page does not exist">
    <Link to="/" className={TEXT_LINK}>
      Go to the queue
    </Link>
  </Page>
);

/** For someone who typed an address their role cannot use. The menu does not offer it. */
const Only = ({
  person,
  needs,
  children,
}: {
  person: Person;
  needs: Permission;
  children: ReactNode;
}) =>
  can(person.role, needs) ? (
    children
  ) : (
    <Page title="Your role cannot open this page" lead="The Guide shows what each role can do.">
      <Link to="/rules" className={TEXT_LINK}>
        See what each role can do
      </Link>
    </Page>
  );

function SignedIn({ session }: { session: Session }) {
  const { person } = session;
  if (!person) return <SignInPage />;
  return (
    <AppShell {...session} person={person}>
      <CrashGuard>
        <Routes>
          <Route path="/" element={<QueuePage person={person} />} />
          <Route path="/files" element={<FilesPage person={person} />} />
          <Route
            path="/inbox"
            element={
              <Only person={person} needs={Permission.workFiles}>
                <InboxPage />
              </Only>
            }
          />
          <Route path="/submissions/:id" element={<SubmissionPage person={person} />} />
          <Route
            path="/records"
            element={
              <Only person={person} needs={Permission.seeRecords}>
                <RecordsPage />
              </Only>
            }
          />
          <Route path="/rules" element={<RulesPage person={person} />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </CrashGuard>
    </AppShell>
  );
}

function Pages() {
  const { data: session, error, refetch } = useQuery(sessionQuery);
  if (!session)
    return error ? <PageFailure error={error} onRetry={() => void refetch()} /> : <AppSkeleton />;
  return (
    <Routes>
      <Route path="/checklist" element={<ChecklistPage person={session.person} />} />
      <Route path="*" element={<SignedIn session={session} />} />
    </Routes>
  );
}

export const App = () => (
  <>
    <CrashGuard>
      <Pages />
    </CrashGuard>
    <OfflineBar />
  </>
);
