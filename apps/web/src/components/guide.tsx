import {
  Appetite,
  authorityFor,
  type DecidingRole,
  DecidingRoleSchema,
  GuideResult,
  LEVEL,
  type Role,
  ROLE_LABEL,
  type Rules,
  STATE_NAMES,
} from '@tarnfield/shared';
import { BULLETS, COLUMNS } from './frame';

const million = (amount: number) => `$${(amount / 1e6).toLocaleString('en-US')} million`;

/** What a role can do with a file. Worked out by the same code that enforces it. */
function powerOver(
  role: DecidingRole,
  file: { insuredValue: number; guide: GuideResult },
  rules: Rules,
) {
  const { quote, decline } = authorityFor(file, rules);
  if (LEVEL[role] >= LEVEL[quote]) return { text: 'Quote or decline', isFree: true };
  if (LEVEL[role] >= LEVEL[decline]) return { text: 'Decline', isFree: true };
  return { text: 'Must refer', isFree: false };
}

/** Who can decide a file, for every kind of file there is. */
export function WhoDecides({ rules, role: own }: { rules: Rules; role: Role }) {
  const { underwriter, senior } = rules.insuredValueLimits;
  const files = [
    { name: 'Fits the guide', size: `Up to ${million(underwriter)}`, insuredValue: underwriter },
    {
      name: 'Fits the guide',
      size: `${million(underwriter)} to ${million(senior)}`,
      insuredValue: senior,
    },
    { name: 'Fits the guide', size: `Above ${million(senior)}`, insuredValue: senior + 1 },
    {
      name: 'Has any reason to refer',
      size: `Even below ${million(underwriter)}`,
      insuredValue: underwriter,
      guide: GuideResult.refer,
    },
    {
      name: 'A business we decline',
      size: `Below ${million(underwriter)}`,
      insuredValue: underwriter,
      guide: GuideResult.decline,
    },
  ];
  const columnClass = (role: Role) => `px-3 py-3 ${role === own ? 'bg-tint' : ''}`;
  return (
    <section className="mb-10">
      <h2>Who decides</h2>
      <p className="text-soft">
        It depends on two things: the total insured value, and whether the file has a reason to
        refer.
      </p>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-170 text-left align-top">
          <thead>
            <tr className="border-b border-rule">
              <th className="py-3 pr-3">The file</th>
              {DecidingRoleSchema.options.map((role) => (
                <th key={role} className={columnClass(role)}>
                  {ROLE_LABEL[role]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {files.map(({ name, size, insuredValue, guide = GuideResult.fits }) => (
              <tr key={size}>
                <th scope="row" className="py-3 pr-3">
                  {name}
                  <span className="block font-normal text-soft">{size}</span>
                </th>
                {DecidingRoleSchema.options.map((role) => {
                  const { text, isFree } = powerOver(role, { insuredValue, guide }, rules);
                  return (
                    <td
                      key={role}
                      className={`${columnClass(role)} ${isFree ? 'text-quote' : 'text-refer'}`}
                    >
                      {text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Every reason to refer, in words, with who it goes to. */
export function ReasonsToRefer({ rules }: { rules: Rules }) {
  const refused = Object.entries(STATE_NAMES)
    .filter(([state]) => !rules.states.includes(state))
    .map(([, name]) => name);
  const refusedTypes = rules.buildingTypes
    .filter(({ isAccepted }) => !isAccepted)
    .map(({ label }) => label.toLowerCase());
  const reasons = [
    `A building is more than ${rules.maxBuildingAgeYears} years old.`,
    refusedTypes.length > 0 && `A building is ${refusedTypes.join(' or ')}.`,
    refused.length > 0 && `A building is in ${listOf(refused)}.`,
    `There were ${rules.repeatedClaimsCount} or more claims in the last ${rules.claimsWindowYears} years.`,
    'The type of business is not in the guide.',
    `The locations add up to a different value from the one the broker states, by more than ${rules.valueMismatchPercent}%.`,
    'The documents contradict each other, or contain something suspicious.',
    'Revenue is falling.',
    'The start date has passed.',
  ].filter((reason) => reason !== false);
  return (
    <section className="mb-10">
      <h2>Reasons to refer</h2>
      <p>
        If any one of these is true, <strong>an underwriter must refer the file</strong>, whatever
        its size. It goes to a <strong>{ROLE_LABEL.senior}</strong>, or to the{' '}
        <strong>{ROLE_LABEL.cuo}</strong> when it is worth more than{' '}
        {million(rules.insuredValueLimits.senior)}.
      </p>
      <ul className={BULLETS}>
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </section>
  );
}

const listOf = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0];

/** What Tarnfield wants, and what it turns down. */
export function WhatWeInsure({ rules }: { rules: Rules }) {
  const businesses = (appetite: Appetite) =>
    rules.classes.filter((business) => business.appetite === appetite);
  return (
    <section className={`${COLUMNS} mb-10`}>
      <div>
        <h2>Businesses we want</h2>
        <ul className={BULLETS}>
          {businesses(Appetite.wanted).map(({ id, label }) => (
            <li key={id}>{label}</li>
          ))}
        </ul>
      </div>
      <div>
        <h2>Businesses we decline</h2>
        <ul className={BULLETS}>
          {businesses(Appetite.declined).map(({ id, label }) => (
            <li key={id}>{label}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
