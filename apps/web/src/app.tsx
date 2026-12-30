import { useQuery } from '@tanstack/react-query';
import type { Session } from '@tarnfield/shared';
import { Link, Route, Routes } from 'react-router';
import { AppShell } from './components/app-shell';
import { TEXT_LINK } from './components/buttons';
import { Loading, Page, Problem } from './components/frame';
import { sessionQuery } from './lib/queries';
import { ChecklistPage } from './routes/checklist';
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

function SignedIn({ session }: { session: Session }) {
  const { person } = session;
  if (!person) return <SignInPage />;
  return (
    <AppShell {...session} person={person}>
      <Routes>
        <Route path="/" element={<QueuePage person={person} />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/submissions/:id" element={<SubmissionPage person={person} />} />
        <Route path="/records" element={<RecordsPage />} />
        <Route path="/rules" element={<RulesPage person={person} />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  const { data: session, error } = useQuery(sessionQuery);
  if (error && !session) return <Problem error={error} />;
  if (!session) return <Loading />;
  return (
    <Routes>
      <Route path="/checklist" element={<ChecklistPage />} />
      <Route path="*" element={<SignedIn session={session} />} />
    </Routes>
  );
}
