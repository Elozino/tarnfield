import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { TEXT_BUTTON } from '@/components/buttons';
import { Field, INPUT } from '@/components/form';
import { LIST, Notice, Page, Problem } from '@/components/frame';
import { SearchIcon } from '@/components/icons';
import { LineSkeleton, RowsSkeleton } from '@/components/loading';
import { SubmissionRow } from '@/components/submission-row';
import { when } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { recordCheckQuery, recordsQuery } from '@/lib/queries';

function Seal() {
  const { data, error, refetch } = useQuery(recordCheckQuery);
  if (!data) return error ? <Problem error={error} onRetry={refetch} /> : <LineSkeleton />;
  if (!data.ok) {
    return (
      <Notice>
        Entry {data.brokenAt} has been changed or removed since it was written. Tell the compliance
        lead.
      </Notice>
    );
  }
  return (
    <output className="mb-4 block rounded-card bg-quote-tint px-3 py-2.5">
      All {data.events} entries are intact. Each one is sealed to the entry before it.{' '}
      <button className={TEXT_BUTTON} onClick={() => void refetch()}>
        Check again
      </button>
    </output>
  );
}

export function RecordsPage() {
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const { data, error, refetch } = useQuery(recordsQuery(search));
  return (
    <Page
      title="Records"
      lead="For any submission: what was used, what was recommended, who decided and why."
    >
      <Seal />
      <Field label="Find a submission">
        {(id) => (
          <div className="relative">
            <SearchIcon />
            <input
              id={id}
              type="search"
              placeholder="Search by business, broker or reference"
              className={`${INPUT} pl-10 placeholder:text-soft`}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        )}
      </Field>
      <Problem error={error} onRetry={refetch} />
      {!data && !error && <RowsSkeleton />}
      {data?.length === 0 && (
        <p className="text-soft">
          {search ? `Nothing matches “${search}”.` : 'No submissions yet.'}
        </p>
      )}
      {data && data.length > 0 && (
        <ul className={LIST}>
          {data.map((item) => (
            <SubmissionRow
              key={item.id}
              item={item}
              note={`Received ${when(item.receivedAt)}`}
              showDesk
            />
          ))}
        </ul>
      )}
    </Page>
  );
}
