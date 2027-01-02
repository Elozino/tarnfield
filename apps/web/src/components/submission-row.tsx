import { isClosed, isOpenForDecision, type QueueItem, withDesk } from '@tarnfield/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { age, shortDay, usd } from '@/lib/format';
import { ARRIVES, delay } from './frame';
import { LateText, StatusText, Verdict } from './labels';

/** One submission in a list. `note` is the line in the middle. */
export function SubmissionRow({
  item,
  note,
  place,
  showDesk = false,
}: {
  item: QueueItem;
  note: ReactNode;
  /** Where it comes in a list whose rows arrive one after another. */
  place?: number;
  /** In a list that mixes everyone’s files: where this one is, and with whom. */
  showDesk?: boolean;
}) {
  const recommendation = isOpenForDecision(item.status) ? item.recommendation : null;
  return (
    <li
      className={place === undefined ? undefined : ARRIVES}
      style={place === undefined ? undefined : delay(place)}
    >
      <Link
        to={`/submissions/${item.id}`}
        className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-5 py-3.5 -outline-offset-3! transition-colors hover:bg-ground sm:grid-cols-[minmax(180px,1.1fr)_2fr_auto]"
      >
        <span>
          <strong className="block text-lg leading-snug font-normal">{item.insuredName}</strong>
          <span className="text-sm text-soft">
            {item.brokerName}, {item.ref}
          </span>
        </span>
        <span className="max-sm:order-3 max-sm:col-span-2">{note}</span>
        <span className="grid min-w-36 justify-items-end gap-0.5 text-sm text-soft">
          {(showDesk || !recommendation) && <StatusText status={item.status} />}
          {showDesk && !isClosed(item.status) && (
            <span className="text-right text-ink">{withDesk(item.desk)}</span>
          )}
          {recommendation && (
            <>
              <Verdict action={recommendation} />
              <span>{usd(item.insuredValue)} insured</span>
            </>
          )}
          {item.startDate && <span>Starts {shortDay(item.startDate)}</span>}
          <span>{age(item.receivedAt)}</span>
          {item.isLate && <LateText />}
        </span>
      </Link>
    </li>
  );
}
