import {
  can,
  Permission,
  FIELD_LABEL,
  type Person,
  REQUIRED_LOCATION,
  REQUIRED_SCALARS,
} from '@tarnfield/shared';
import { Link } from 'react-router';
import { TEXT_LINK } from '@/components/buttons';
import { BULLETS, Page } from '@/components/frame';

/** Public. Built from the same lists the server checks, so it cannot fall out of step. */
const SECTIONS = [
  { title: 'About the business', items: REQUIRED_SCALARS.map((f) => FIELD_LABEL[f]) },
  { title: 'For every location', items: REQUIRED_LOCATION.map((f) => FIELD_LABEL[f]) },
  {
    title: 'Claims',
    items: ['Claims history for the last five years, or a line saying there were none'],
  },
  {
    title: 'Helpful, not required',
    items: [
      'Revenue for the last three years',
      'Construction type and sprinklers for each building',
    ],
  },
];

/** Where the reader came from: the inbox links here, and so does the sign-in page. */
function wayBack(person: Person | null) {
  if (!person) return { to: '/', label: 'Back to sign in' };
  return can(person.role, Permission.workFiles)
    ? { to: '/inbox', label: 'Back to the inbox' }
    : { to: '/', label: 'Back to the queue' };
}

export function ChecklistPage({ person }: { person: Person | null }) {
  const { to, label } = wayBack(person);
  return (
    <main>
      <Page
        title="What to send with a submission"
        lead="A submission with all of this goes straight to an underwriter. If something is missing, we email you a list."
      >
        {SECTIONS.map(({ title, items }) => (
          <section key={title} className="mb-6">
            <h2>{title}</h2>
            <ul className={BULLETS}>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <Link to={to} className={TEXT_LINK}>
          {label}
        </Link>
      </Page>
    </main>
  );
}
