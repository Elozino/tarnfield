import type { DocumentView } from '@tarnfield/shared';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction } from '@/lib/queries';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../buttons';
import { TextField } from '../form';
import { Problem, Sheet } from '../frame';
import { fileAddress } from './source';

/** What an agent copied out of a scan, for a person to compare with the scan before it is used. */
export function ScanCheck({
  submissionId,
  scan: { id, name, content },
  canWork,
}: {
  submissionId: string;
  scan: DocumentView;
  canWork: boolean;
}) {
  const [text, setText] = useState(content);
  const save = useAction(() => api.post(`submissions/${submissionId}/scans/${id}`, { text }));
  return (
    <Sheet
      title={`Check the scan: ${name}`}
      aside={
        <a className={SECONDARY_BUTTON} href={fileAddress(submissionId, id)}>
          Open the scan
        </a>
      }
    >
      <p>
        The Scan agent copied out these words. It can misread a figure, and nothing else can catch
        that, so the file waits until a person has compared them with the scan.
      </p>
      {canWork && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <TextField
            label="Words in the scan"
            hint="Fix what is wrong. [unreadable] marks what the agent could not make out."
            rows={12}
            value={text}
            onChange={setText}
          />
          <Problem error={save.error} />
          <button className={PRIMARY_BUTTON} disabled={save.isPending}>
            These words match the scan
          </button>
        </form>
      )}
    </Sheet>
  );
}
