import { ActorType, can, Permission, type Person, type SubmissionDetail } from '@tarnfield/shared';
import { when } from '@/lib/format';
import { SECONDARY_BUTTON } from '../buttons';
import { Sheet } from '../frame';

const textOf = (value: unknown) => (typeof value === 'string' ? value : null);

/** Everything that happened to a submission, in order, by agents and people. */
export const History = ({
  submission: { id, events },
  person,
}: {
  submission: SubmissionDetail;
  person: Person;
}) => (
  <Sheet
    title="History"
    aside={
      can(person.role, Permission.downloadRecords) && (
        <a className={SECONDARY_BUTTON} href={`/api/records/${id}/export`}>
          Download the full record
        </a>
      )
    }
  >
    <ol className="divide-y divide-rule">
      {events.map(({ seq, at, action, actor, actorType, detail }) => {
        const why = textOf(detail.reason) ?? textOf(detail.why);
        return (
          <li key={seq} className="grid gap-x-4 py-3 sm:grid-cols-[136px_1fr]">
            <time dateTime={at} className="text-sm leading-6 text-soft">
              {when(at)}
            </time>
            <div>
              <span className={actorType === ActorType.person ? 'font-medium' : undefined}>
                {action}
              </span>
              <span className="block text-sm text-soft">{actor}</span>
              {why && <p className="mt-1 mb-0">{why}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  </Sheet>
);
