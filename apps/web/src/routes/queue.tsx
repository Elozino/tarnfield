import { useQuery } from '@tanstack/react-query';
import {
  can,
  LATE_AFTER_WORKING_DAYS,
  LEVEL,
  Permission,
  type Person,
  type QueueItem,
  type QueueView,
  Role,
  ROLE_LABEL,
  SubmissionStatus,
} from '@tarnfield/shared';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { SECONDARY_BUTTON } from '@/components/buttons';
import { PageFailure } from '@/components/failure';
import { RADIO } from '@/components/form';
import { LIST, Notice, Page, Problem, SHEET } from '@/components/frame';
import { QueueSkeleton } from '@/components/loading';
import { SubmissionRow } from '@/components/submission-row';
import { duration, plural } from '@/lib/format';
import { queueQuery } from '@/lib/queries';

/** An underwriter sees what underwriters hold; more senior people see what was passed to them. */
const isFor = (person: Person, item: QueueItem) =>
  LEVEL[person.role] > 0 && person.role === item.assignedRole;

function title(person: Person, waiting: number, toCheck: number) {
  if (waiting) return `${waiting} ${waiting === 1 ? 'file is' : 'files are'} waiting for you`;
  if (person.role === Role.assistant && toCheck) return `${toCheck} to check`;
  return 'Queue';
}

const Order = { oldest: 'oldest', start: 'start' } as const;
type Order = (typeof Order)[keyof typeof Order];
const ORDERS: [Order, string][] = [
  [Order.oldest, 'Oldest first'],
  [Order.start, 'Cover starts soonest'],
];
/** Files without a start date go last. */
const byStart = (one: QueueItem, other: QueueItem) =>
  (one.startDate ?? '9').localeCompare(other.startDate ?? '9');

const OrderPicker = ({ order, onChange }: { order: Order; onChange: (order: Order) => void }) => (
  <fieldset className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-1">
    <legend className="sr-only">Order</legend>
    {ORDERS.map(([value, label]) => (
      <label key={value} className="flex cursor-pointer items-center gap-2">
        <input
          type="radio"
          name="order"
          className={RADIO}
          checked={order === value}
          onChange={() => onChange(value)}
        />
        {label}
      </label>
    ))}
  </fieldset>
);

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

/** Says it once at the top, because a long list hides what is late further down. */
const LateFiles = ({ count }: { count: number }) =>
  count > 0 && (
    <Notice>
      {plural(count, 'file')} {count === 1 ? 'has' : 'have'} waited more than{' '}
      {plural(LATE_AFTER_WORKING_DAYS, 'working day')} for us. Look for “Waiting too long”.
    </Notice>
  );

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
  const [order, setOrder] = useState<Order>(Order.oldest);
  if (!data)
    return error ? <PageFailure error={error} onRetry={() => void refetch()} /> : <QueueSkeleton />;

  const { stats } = data;
  const items = order === Order.start ? data.items.toSorted(byStart) : data.items;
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
      <LateFiles count={items.filter(({ isLate }) => isLate).length} />
      {items.length > 1 && <OrderPicker order={order} onChange={setOrder} />}
      {items.length === 0 && <Empty canAdd={can(person.role, Permission.workFiles)} />}
      <Group
        title="Waiting for you"
        note={
          order === Order.start
            ? 'The soonest start date first.'
            : 'Files already in approval first, then complete ones, oldest first.'
        }
        items={mine}
      />
      <Group
        title="Needs a person to check"
        note="A value or a scan to check, or an email to the broker to approve."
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
