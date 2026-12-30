import { useQuery } from '@tanstack/react-query';
import {
  can,
  LEVEL,
  Permission,
  type Person,
  type QueueItem,
  type QueueView,
  Role,
  ROLE_LABEL,
  SubmissionStatus,
} from '@tarnfield/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { SECONDARY_BUTTON } from '@/components/buttons';
import { PageFailure } from '@/components/failure';
import { LIST, Page, Problem, SHEET } from '@/components/frame';
import { QueueSkeleton } from '@/components/loading';
import { SubmissionRow } from '@/components/submission-row';
import { duration } from '@/lib/format';
import { queueQuery } from '@/lib/queries';

/** An underwriter sees what underwriters hold; more senior people see what was passed to them. */
const isFor = (person: Person, item: QueueItem) =>
  LEVEL[person.role] > 0 && person.role === item.assignedRole;

function title(person: Person, waiting: number, toCheck: number) {
  if (waiting) return `${waiting} ${waiting === 1 ? 'file is' : 'files are'} waiting for you`;
  if (person.role === Role.assistant && toCheck) return `${toCheck} to check`;
  return 'Queue';
}

const Strong = ({ children }: { children: ReactNode }) => (
  <strong className="text-ink">{children}</strong>
);

const Stats = ({ stats }: { stats: NonNullable<QueueView['stats']> }) => (
  <p className="mb-8 flex max-w-none flex-wrap gap-x-8 gap-y-1 text-soft">
    {stats.firstResponseSeconds !== null && (
      <span>
        Brokers hear back in <Strong>{duration(stats.firstResponseSeconds)}</Strong>
      </span>
    )}
    <span>
      <Strong>{stats.decided}</Strong> closed
    </span>
    {stats.decisions > 0 && (
      <span>
        People agreed with{' '}
        <Strong>
          {stats.agreed} of {stats.decisions}
        </Strong>{' '}
        recommendations
      </span>
    )}
  </p>
);

function Group({ title: name, note, items }: { title: string; note: string; items: QueueItem[] }) {
  if (items.length === 0) return null;
  return (
    <section className="mb-9">
      <h2 className="mb-0">
        {name} <span className="font-medium text-soft">{items.length}</span>
      </h2>
      <p className="text-soft">{note}</p>
      <ul className={LIST}>
        {items.map((item, i) => (
          <SubmissionRow key={item.id} item={item} note={item.headline} place={i} />
        ))}
      </ul>
    </section>
  );
}

const Empty = ({ canAdd }: { canAdd: boolean }) => (
  <div className={SHEET}>
    <p>Nothing is waiting. New submissions appear here as they arrive.</p>
    {canAdd && (
      <Link to="/inbox" className={SECONDARY_BUTTON}>
        Add a submission
      </Link>
    )}
  </div>
);

export function QueuePage({ person }: { person: Person }) {
  const { data, error, refetch } = useQuery(queueQuery);
  if (!data)
    return error ? <PageFailure error={error} onRetry={() => void refetch()} /> : <QueueSkeleton />;

  const { items, stats } = data;
  const withStatus = (...statuses: SubmissionStatus[]) =>
    items.filter((item) => statuses.includes(item.status));
  const open = withStatus(SubmissionStatus.in_approval, SubmissionStatus.ready);
  const mine = open.filter((item) => isFor(person, item));
  const others = open.filter((item) => !isFor(person, item));
  const holders = [...new Set(others.map((item) => ROLE_LABEL[item.assignedRole]))];
  const toCheck = withStatus(SubmissionStatus.needs_check, SubmissionStatus.failed);

  return (
    <Page title={title(person, mine.length, toCheck.length)}>
      {stats && <Stats stats={stats} />}
      <Problem error={error} />
      {items.length === 0 && <Empty canAdd={can(person.role, Permission.workFiles)} />}
      <Group
        title="Waiting for you"
        note="Files already in approval first, then complete ones, oldest first."
        items={mine}
      />
      <Group
        title="Needs a person to check"
        note="The agents stopped because they could not prove or finish something."
        items={toCheck}
      />
      <Group
        title={mine.length ? 'With someone else' : 'Ready for a decision'}
        note={`Held by: ${holders.join(', ')}.`}
        items={others}
      />
      <Group
        title="Being prepared"
        note="The agents are reading these now."
        items={withStatus(SubmissionStatus.preparing)}
      />
      <Group
        title="Waiting for the broker"
        note="These join the queue when the missing details arrive."
        items={withStatus(SubmissionStatus.needs_info)}
      />
    </Page>
  );
}
