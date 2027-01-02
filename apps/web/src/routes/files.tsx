import { useQuery } from '@tanstack/react-query';
import {
  can,
  type Desk,
  DESK_LABEL,
  DeskSchema,
  desksSeenBy,
  Permission,
  type Person,
  type QueueItem,
} from '@tarnfield/shared';
import { useSearchParams } from 'react-router';
import { PageFailure } from '@/components/failure';
import { LIST, Page, Problem } from '@/components/frame';
import { RowsSkeleton } from '@/components/loading';
import { SubmissionRow } from '@/components/submission-row';
import { agreement } from '@/lib/format';
import { allFilesQuery, queueQuery } from '@/lib/queries';

const CHIP =
  'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-btn bg-sheet px-3.5 inset-ring inset-ring-control hover:inset-ring-ink aria-pressed:bg-ink aria-pressed:text-ground';

/** What a desk does with a file, under its name. */
const NOTE: Record<Desk, string> = {
  assistant: 'A value or a scan to check, or an email to the broker to approve.',
  underwriter: 'Complete, and within an underwriter’s limit.',
  senior: 'Above an underwriter’s limit, or with a reason to refer.',
  cuo: 'Above every other limit, or referred to the chief.',
  deciders: 'Complete, and waiting for a decision.',
  broker: 'We asked for something, and wait for the reply.',
  agents: 'The agents are reading these now.',
  closed: 'Quoted or declined.',
};

function DeskPicker({
  desks,
  items,
  picked,
  onPick,
}: {
  desks: Desk[];
  items: QueueItem[];
  picked: Desk | undefined;
  onPick: (desk?: Desk) => void;
}) {
  const chip = (label: string, count: number, desk?: Desk) => (
    <button
      key={label}
      type="button"
      className={CHIP}
      aria-pressed={picked === desk}
      onClick={() => onPick(desk)}
    >
      {label} <span className="opacity-70">{count}</span>
    </button>
  );
  return (
    <fieldset className="mb-8 flex flex-wrap gap-2">
      <legend className="sr-only">Who has it</legend>
      {chip('Everyone', items.length)}
      {desks.map((desk) =>
        chip(DESK_LABEL[desk], items.filter((item) => item.desk === desk).length, desk),
      )}
    </fieldset>
  );
}

/** The whole team’s decisions, so it sits with the whole team’s files and not on one person’s queue. */
function Agreement() {
  const { data } = useQuery(queueQuery);
  const text = data?.stats && agreement(data.stats.agreed, data.stats.decisions);
  return text ? <p className="text-soft">{text}</p> : null;
}

/** Every file and who has the next step, for anyone who wants the whole picture. */
export function FilesPage({ person }: { person: Person }) {
  const { data: items, error, refetch } = useQuery(allFilesQuery);
  const [params, setParams] = useSearchParams();
  const desks = desksSeenBy(person.role);
  // In the address, so going back from a file returns to the same list.
  const asked = DeskSchema.safeParse(params.get('with')).data;
  const picked = desks.find((desk) => desk === asked);
  if (!items && error) return <PageFailure error={error} onRetry={() => void refetch()} />;
  const shown = (picked ? [picked] : desks)
    .map((desk) => ({ desk, files: (items ?? []).filter((item) => item.desk === desk) }))
    .filter(({ files }) => picked || files.length > 0);
  return (
    <Page title="All files" lead="Every submission, how far it has come and who has the next step.">
      <Problem error={error} />
      {can(person.role, Permission.seeResults) && <Agreement />}
      {!items && <RowsSkeleton />}
      {items && (
        <DeskPicker
          desks={desks}
          items={items}
          picked={picked}
          onPick={(desk) => setParams(desk ? { with: desk } : {}, { replace: true })}
        />
      )}
      {items &&
        shown.map(({ desk, files }) => (
          <section key={desk} className="mb-9">
            <h2 className="mb-0">
              {DESK_LABEL[desk]} <span className="font-medium text-soft">{files.length}</span>
            </h2>
            <p className="text-soft">{files.length ? NOTE[desk] : 'Nothing here right now.'}</p>
            {files.length > 0 && (
              <ul className={LIST}>
                {files.map((item) => (
                  <SubmissionRow key={item.id} item={item} note={item.headline} showDesk />
                ))}
              </ul>
            )}
          </section>
        ))}
    </Page>
  );
}
