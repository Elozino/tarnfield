import {
  isClosed,
  MessageStatus,
  type SubmissionDetail,
  SubmissionStatus,
} from '@tarnfield/shared';
import { useState } from 'react';
import { api } from '@/lib/api';
import { when } from '@/lib/format';
import { useAction } from '@/lib/queries';
import { type PickedFile, toUploads } from '@/lib/uploads';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../buttons';
import { FilePicker } from '../file-picker';
import { TextField } from '../form';
import { Notice, Problem, Sheet } from '../frame';

type Message = SubmissionDetail['messages'][number];

function Compose({
  submission,
  held,
  onClose,
}: {
  submission: SubmissionDetail;
  /** An agent's email that broke a rule, for a person to fix and send. */
  held: Message | undefined;
  onClose: () => void;
}) {
  const [subject, setSubject] = useState(held?.subject ?? `${submission.insuredName}: a question`);
  const [body, setBody] = useState(held?.body ?? '');
  const send = useAction(
    () => api.post(`submissions/${submission.id}/emails`, { subject, body }),
    onClose,
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      {held && (
        <Notice>
          The Broker agent’s email was held. {held.heldReason} Read it, fix it, then send it.
        </Notice>
      )}
      <dl className="mb-4">
        <dt className="font-medium">To</dt>
        <dd>
          {submission.brokerEmail} <span className="text-soft">({submission.brokerName})</span>
        </dd>
      </dl>
      <TextField label="Subject" value={subject} onChange={setSubject} />
      <TextField label="Message" rows={7} value={body} onChange={setBody} />
      <p className="text-sm text-soft">
        In this demo, emails are kept here and do not leave Tarnfield.
      </p>
      <Problem error={send.error} />
      <div className="flex gap-2">
        <button className={PRIMARY_BUTTON} disabled={send.isPending}>
          Send email
        </button>
        {!held && (
          <button type="button" className={SECONDARY_BUTTON} onClick={onClose}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** Stands in for the broker's reply reaching the shared mailbox. */
function AddReply({ submission: { id, sampleReply } }: { submission: SubmissionDetail }) {
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const add = useAction(async () =>
    api.post(`submissions/${id}/replies`, { body, files: await toUploads(files) }),
  );
  const addSample = useAction(() => api.post(`samples/replies/${id}`));
  const isPending = add.isPending || addSample.isPending;
  return (
    <form
      className="mt-5 border-t border-rule"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
    >
      <h3>When the broker replies</h3>
      <p className="text-sm text-soft">This stands in for the reply reaching the shared mailbox.</p>
      {sampleReply && (
        <button
          type="button"
          className={`${SECONDARY_BUTTON} mb-4`}
          disabled={isPending}
          onClick={() => addSample.mutate()}
        >
          Use the sample reply
        </button>
      )}
      <TextField
        label={sampleReply ? 'Or paste a reply' : 'Reply'}
        rows={4}
        value={body}
        onChange={setBody}
      />
      <FilePicker files={files} onChange={setFiles} />
      <Problem error={add.error ?? addSample.error} />
      <button className={SECONDARY_BUTTON} disabled={isPending}>
        Add reply
      </button>
    </form>
  );
}

export function BrokerEmails({
  submission,
  canWork,
}: {
  submission: SubmissionDetail;
  canWork: boolean;
}) {
  const { status, messages } = submission;
  const [isWriting, setIsWriting] = useState(false);
  const sent = messages.filter((message) => message.status === MessageStatus.sent);
  const held =
    status === SubmissionStatus.needs_check
      ? messages.findLast((message) => message.status === MessageStatus.held)
      : undefined;
  const canWrite = canWork && !isClosed(status) && status !== SubmissionStatus.preparing;
  const isOpen = canWrite && (isWriting || held !== undefined);

  return (
    <Sheet
      title="Emails to the broker"
      aside={
        canWrite &&
        !isOpen && (
          <button className={SECONDARY_BUTTON} onClick={() => setIsWriting(true)}>
            Write to the broker
          </button>
        )
      }
    >
      {sent.length === 0 && !isOpen && <p className="mb-0 text-soft">None sent yet.</p>}
      {sent.map(({ id, subject, body, author, toEmail, createdAt }) => (
        <details key={id} className="border-t border-rule py-3">
          <summary className="cursor-pointer">
            {subject}
            <span className="block pl-4 text-sm text-soft">
              {author} to {toEmail}, {when(createdAt)}
            </span>
          </summary>
          <p className="mt-3 mb-0 pl-4 whitespace-pre-wrap">{body}</p>
        </details>
      ))}
      {isOpen && (
        <Compose
          key={held?.id}
          submission={submission}
          held={held}
          onClose={() => setIsWriting(false)}
        />
      )}
      {canWork && status === SubmissionStatus.needs_info && <AddReply submission={submission} />}
    </Sheet>
  );
}
