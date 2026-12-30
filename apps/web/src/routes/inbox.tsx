import { useQuery } from '@tanstack/react-query';
import type { SampleOutcome, SampleView } from '@tarnfield/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_LINK } from '@/components/buttons';
import { FilePicker } from '@/components/file-picker';
import { TextField } from '@/components/form';
import { COLUMNS, LIST, Page, Problem, SHEET } from '@/components/frame';
import { Tick } from '@/components/icons';
import { SamplesSkeleton } from '@/components/loading';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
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

const OUTCOME: Record<SampleOutcome, string> = {
  quote: 'recommend a quote',
  decline: 'recommend a decline',
  refer: 'recommend a referral',
  ask: 'draft an email asking for details',
};

/** What should happen, and what really did the last time. */
const TestResult = ({ expected, last }: NonNullable<SampleView['test']>) => (
  <span className="mt-1 block text-sm">
    Should {OUTCOME[expected]}.{' '}
    {last &&
      (last.outcome === expected ? (
        <span className="inline-flex items-center gap-1 text-quote">
          <Tick /> It did, in {plural(last.seconds, 'second')}.
        </span>
      ) : (
        <span className="text-refer">Last time it chose to {OUTCOME[last.outcome]}.</span>
      ))}
  </span>
);

function Samples() {
  const samples = useQuery(samplesQuery);
  const send = useAction((id: string) => api.post<Created>(`samples/${id}`), useOpenSubmission());
  return (
    <section>
      <h2>Ready-made submissions</h2>
      <p className="text-soft">
        Invented, and each one tests something different. Send one in as many times as you like.
      </p>
      <Problem error={send.error} />
      {!samples.data && <Problem error={samples.error} onRetry={samples.refetch} />}
      {samples.isPending && <SamplesSkeleton />}
      {samples.data && (
        <ul className={LIST}>
          {samples.data.map(({ id, subject, brokerName, shows, files, test }) => (
            <li key={id} className="flex items-center justify-between gap-4 px-5 py-3">
              <span>
                <strong className="block">{subject}</strong>
                <span className="block text-sm text-soft">
                  {brokerName}. {shows}.
                </span>
                <span className="block text-sm text-soft">
                  Files:{' '}
                  {files.map((name) => (
                    <a
                      key={name}
                      href={`/api/samples/${id}/files/${encodeURIComponent(name)}`}
                      className={`${TEXT_LINK} mr-2`}
                    >
                      {name}
                    </a>
                  ))}
                </span>
                {test && <TestResult {...test} />}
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
      <h2>Your own submission</h2>
      <p className="text-sm text-soft">
        Write the broker’s email and attach the files. Use invented details, or start from the files
        of a ready-made one.{' '}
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
    lead="This stands in for the shared mailbox. Send in a ready-made submission, or make up your own."
  >
    <div className={COLUMNS}>
      <Samples />
      <OwnEmail />
    </div>
  </Page>
);
