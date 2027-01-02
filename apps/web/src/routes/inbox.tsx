import { useQuery } from '@tanstack/react-query';
import type { SampleView } from '@tarnfield/shared';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_LINK } from '@/components/buttons';
import { FilePicker } from '@/components/file-picker';
import { TextField } from '@/components/form';
import { COLUMNS, LIST, Page, Problem, SHEET } from '@/components/frame';
import { Tick } from '@/components/icons';
import { Verdict } from '@/components/labels';
import { SamplesSkeleton } from '@/components/loading';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { samplesQuery, useAction } from '@/lib/queries';
import { type PickedFile, toUploads } from '@/lib/uploads';

interface Created {
  id: string;
}
const EMPTY = { brokerName: '', brokerEmail: '', subject: '', body: '' };
const TYPE: Record<string, string> = {
  '.pdf': 'PDF',
  '.xlsx': 'Excel',
  '.xls': 'Excel',
  '.docx': 'Word',
};

function useOpenSubmission() {
  const navigate = useNavigate();
  return ({ id }: Created) => void navigate(`/submissions/${id}`);
}

/** What should happen, and what really did the last time. */
const TestResult = ({ expected, last }: NonNullable<SampleView['test']>) => (
  <p className="mt-3 mb-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
    <span>
      Expected: <Verdict action={expected} />
    </span>
    {last &&
      (last.outcome === expected ? (
        <span className="inline-flex items-center gap-1 text-quote">
          <Tick /> Correct last time, in {plural(last.seconds, 'second')}
        </span>
      ) : (
        <span>
          Last time: <Verdict action={last.outcome} />
        </span>
      ))}
  </p>
);

/** Opens a sample's file. Its name and type stay together when the line wraps. */
function SampleFile({ sampleId, name }: { sampleId: string; name: string }) {
  const dot = name.lastIndexOf('.');
  return (
    <a
      href={`/api/samples/${sampleId}/files/${encodeURIComponent(name)}`}
      className="py-1 whitespace-nowrap"
    >
      <span className={TEXT_LINK}>{name.slice(0, dot)}</span>{' '}
      <span className="text-xs text-soft">{TYPE[name.slice(dot)]}</span>
    </a>
  );
}

interface SampleRowProps {
  sample: SampleView;
  isBusy: boolean;
  isSending: boolean;
  onSend: () => void;
}

const SampleRow = ({ sample, isBusy, isSending, onSend }: SampleRowProps) => (
  <li className="p-5">
    <div className="flex items-start justify-between gap-4">
      <div>
        <h3 className="mt-0 mb-1">{sample.company}</h3>
        <p className="mb-0 text-soft">{sample.shows}</p>
      </div>
      <button className={SECONDARY_BUTTON} disabled={isBusy} onClick={onSend}>
        {isSending ? 'Sending…' : 'Send in'}
        <span className="sr-only"> {sample.company}</span>
      </button>
    </div>
    {sample.test && <TestResult {...sample.test} />}
    <div className="mt-1.5 flex flex-wrap gap-x-5 text-sm">
      {sample.files.map((name) => (
        <SampleFile key={name} sampleId={sample.id} name={name} />
      ))}
    </div>
  </li>
);

function Samples() {
  const samples = useQuery(samplesQuery);
  const send = useAction((id: string) => api.post<Created>(`samples/${id}`), useOpenSubmission());
  const row = (sample: SampleView) => (
    <SampleRow
      key={sample.id}
      sample={sample}
      isBusy={send.isPending}
      isSending={send.isPending && send.variables === sample.id}
      onSend={() => send.mutate(sample.id)}
    />
  );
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
        <>
          <ul className={LIST}>{samples.data.filter(({ inQueue }) => !inQueue).map(row)}</ul>
          <h2 className="mt-8">In the queue from the start</h2>
          <p className="text-soft">Send one in again to get a fresh copy, still to be decided.</p>
          <ul className={LIST}>{samples.data.filter(({ inQueue }) => inQueue).map(row)}</ul>
        </>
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
