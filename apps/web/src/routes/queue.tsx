import { useQuery } from '@tanstack/react-query';
import {
  can,
  LATE_AFTER_WORKING_DAYS,
  Permission,
  type Person,
  type QueueItem,
  type QueueView,
  Role,
  ROLE_LABEL,
} from '@tarnfield/shared';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { SECONDARY_BUTTON, TEXT_LINK } from '@/components/buttons';
import { PageFailure } from '@/components/failure';
import { RADIO } from '@/components/form';
import { LIST, Notice, Page, Problem, SHEET } from '@/components/frame';
import { QueueSkeleton } from '@/components/loading';
import { SubmissionRow } from '@/components/submission-row';
import { duration, plural } from '@/lib/format';
import { queueQuery } from '@/lib/queries';

const title = (waiting: number) =>
  waiting ? `${waiting} ${waiting === 1 ? 'file is' : 'files are'} waiting for you` : 'Queue';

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

/** Says it once at the top, because a long list hides what is late further down. */
const LateFiles = ({ count }: { count: number }) =>
  count > 0 && (
    <Notice>
      {plural(count, 'file')} {count === 1 ? 'has' : 'have'} waited more than{' '}
      {plural(LATE_AFTER_WORKING_DAYS, 'working day')} for us. Look for “Waiting too long”.
    </Notice>
  );

const Empty = ({ role }: { role: Role }) => (
  <div className={SHEET}>
    <p>
      {role === Role.compliance
        ? 'Compliance reads every file and decides none, so nothing waits here.'
        : 'Nothing is waiting for you. Your files appear here as they need you.'}
    </p>
    {can(role, Permission.workFiles) && (
      <Link to="/inbox" className={SECONDARY_BUTTON}>
        Add a submission
      </Link>
    )}
  </div>
);

/** The same page for every role. Only the files on it differ: each role gets its own. */
export function QueuePage({ person }: { person: Person }) {
  const { data, error, refetch } = useQuery(queueQuery);
  const [order, setOrder] = useState<Order>(Order.oldest);
  if (!data)
    return error ? <PageFailure error={error} onRetry={() => void refetch()} /> : <QueueSkeleton />;

  const { stats, elsewhere } = data;
  const items = order === Order.start ? data.items.toSorted(byStart) : data.items;

  return (
    <Page title={title(items.length)}>
      {stats && <Stats stats={stats} />}
      <Problem error={error} />
      <LateFiles count={items.filter(({ isLate }) => isLate).length} />
      {items.length > 1 && <OrderPicker order={order} onChange={setOrder} />}
      {items.length === 0 && <Empty role={person.role} />}
      {items.length > 0 && (
        <section className="mb-9">
          <h2 className="mb-0">For the {ROLE_LABEL[person.role]}</h2>
          <p className="text-soft">
            {can(person.role, Permission.decide)
              ? 'Files you can decide. Any that someone referred to you come first.'
              : 'A value or a scan to check, or an email to the broker to approve.'}
          </p>
          <ul className={LIST}>
            {items.map((item, i) => (
              <SubmissionRow key={item.id} item={item} note={item.headline} place={i} />
            ))}
          </ul>
        </section>
      )}
      {elsewhere > 0 && (
        <p className="text-soft">
          {plural(elsewhere, 'open file')} {elsewhere === 1 ? 'is' : 'are'} with someone else.{' '}
          <Link to="/files" className={TEXT_LINK}>
            See all files
          </Link>
        </p>
      )}
    </Page>
  );
}
