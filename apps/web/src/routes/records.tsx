import { useQuery } from '@tanstack/react-query';
import { ActorType, MOST_ENTRIES, type RecordEntry } from '@tarnfield/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { TEXT_BUTTON, TEXT_LINK } from '@/components/buttons';
import { Field, INPUT } from '@/components/form';
import { LIST, Notice, Page, Problem } from '@/components/frame';
import { SearchIcon } from '@/components/icons';
import { LineSkeleton, RowsSkeleton } from '@/components/loading';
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

/** What was done comes first, because where the file is now is on All files. */
const Entry = ({ entry: { at, action, actor, actorType, why, file } }: { entry: RecordEntry }) => (
  <li className="grid gap-x-6 gap-y-1 px-5 py-3.5 sm:grid-cols-[136px_1fr_minmax(0,220px)]">
    <time dateTime={at} className="text-sm leading-6 text-soft">
      {when(at)}
    </time>
    <div className="min-w-0 wrap-anywhere">
      <span className={actorType === ActorType.person ? 'font-medium' : undefined}>{action}</span>
      <span className="block text-sm text-soft">{actor}</span>
      {why && <p className="mt-1 mb-0">{why}</p>}
    </div>
    {file && (
      <span className="text-sm sm:text-right">
        <Link to={`/submissions/${file.id}`} className={TEXT_LINK}>
          {file.insuredName}
        </Link>
        <span className="block text-soft">{file.ref}</span>
      </span>
    )}
  </li>
);

export function RecordsPage() {
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const { data, error, refetch } = useQuery(recordsQuery(search));
  return (
    <Page title="Records" lead="Everything that was done, by whom and when, newest first.">
      <Seal />
      <Field label="Find an entry">
        {(id) => (
          <div className="relative">
            <SearchIcon />
            <input
              id={id}
              type="search"
              placeholder="Search by business, broker, reference or person"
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
          {search ? `Nothing matches “${search}”.` : 'Nothing has been done yet.'}
        </p>
      )}
      {data && data.length > 0 && (
        <ul className={LIST}>
          {data.map((entry) => (
            <Entry key={entry.seq} entry={entry} />
          ))}
        </ul>
      )}
      {data?.length === MOST_ENTRIES && (
        <p className="mt-4 text-soft">
          These are the newest {MOST_ENTRIES}. Search to find older ones.
        </p>
      )}
    </Page>
  );
}
