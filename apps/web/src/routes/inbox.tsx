import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_LINK } from '@/components/buttons';
import { FilePicker } from '@/components/file-picker';
import { TextField } from '@/components/form';
import { COLUMNS, LIST, Page, Problem, SHEET } from '@/components/frame';
import { SamplesSkeleton } from '@/components/loading';
import { api } from '@/lib/api';
import { samplesQuery, useAction } from '@/lib/queries';
import { type PickedFile, toUploads } from '@/lib/uploads';

interface Created {
  id: string;
}
const EMPTY = { brokerName: '', brokerEmail: '', subject: '', body: '' };

function useOpenSubmission() {
  const navigate = useNavigate();
  return ({ id }: Created) => void navigate(`/submissions/${id}`);
}

function Samples() {
  const samples = useQuery(samplesQuery);
  const send = useAction((id: string) => api.post<Created>(`samples/${id}`), useOpenSubmission());
  return (
    <section>
      <h2>Sample emails</h2>
      <Problem error={send.error} />
      {!samples.data && <Problem error={samples.error} onRetry={samples.refetch} />}
      {samples.isPending && <SamplesSkeleton />}
      {samples.data && (
        <ul className={LIST}>
          {samples.data.map(({ id, subject, brokerName, shows }) => (
            <li key={id} className="flex items-center justify-between gap-4 px-5 py-3">
              <span>
                <strong className="block">{subject}</strong>
                <span className="text-sm text-soft">
                  {brokerName}. {shows}.
                </span>
              </span>
              <button
                className={SECONDARY_BUTTON}
                disabled={send.isPending}
                onClick={() => send.mutate(id)}
              >
                Send in
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function OwnEmail() {
  const [email, setEmail] = useState(EMPTY);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const send = useAction(
    async () => api.post<Created>('submissions', { ...email, files: await toUploads(files) }),
    useOpenSubmission(),
  );
  const field = (key: keyof typeof EMPTY) => ({
    value: email[key],
    onChange: (value: string) => setEmail({ ...email, [key]: value }),
  });
  return (
    <form
      className={SHEET}
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <h2>Your own email</h2>
      <p className="text-sm text-soft">
        Use invented details only.{' '}
        <Link to="/checklist" className={TEXT_LINK}>
          What a complete submission has
        </Link>
      </p>
      <TextField label="Broker’s firm" {...field('brokerName')} />
      <TextField label="Broker’s email address" type="email" {...field('brokerEmail')} />
      <TextField label="Subject" {...field('subject')} />
      <TextField label="Email" rows={8} {...field('body')} />
      <FilePicker files={files} onChange={setFiles} />
      <Problem error={send.error} />
      <button className={PRIMARY_BUTTON} disabled={send.isPending}>
        Send in
      </button>
    </form>
  );
}

export const InboxPage = () => (
  <Page
    title="Inbox"
    lead="This stands in for the shared mailbox. Send in a sample, or an email of your own."
  >
    <div className={COLUMNS}>
      <Samples />
      <OwnEmail />
    </div>
  </Page>
);
