import { useQuery } from '@tanstack/react-query';
import {
  type Appetite,
  AppetiteSchema,
  can,
  Permission,
  type Person,
  type Rules,
  type RulesView,
  STATE_NAMES,
} from '@tarnfield/shared';
import { useState } from 'react';
import { PRIMARY_BUTTON } from '@/components/buttons';
import { Field, INPUT, RADIO, TextField } from '@/components/form';
import { AccessTable } from '@/components/access-table';
import { PageFailure } from '@/components/failure';
import { BULLETS, COLUMNS, Page, Problem, SHEET } from '@/components/frame';
import { RulesSkeleton } from '@/components/loading';
import { api } from '@/lib/api';
import { usd, when } from '@/lib/format';
import { rulesQuery, useAction } from '@/lib/queries';

const APPETITE_LABEL: Record<Appetite, string> = {
  wanted: 'Wanted',
  borderline: 'Borderline, refer',
  declined: 'Decline',
};

interface SectionProps {
  rules: Rules;
  /** Absent for people who may only read the rules. */
  onChange?: ((rules: Rules) => void) | undefined;
}

function NumberField({
  label,
  hint,
  value,
  isMoney = false,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number | null;
  isMoney?: boolean;
  onChange?: ((value: number | null) => void) | undefined;
}) {
  const shown = value === null ? 'Not set' : isMoney ? usd(value) : value;
  return (
    <Field label={label} hint={hint}>
      {(id) =>
        onChange ? (
          <input
            id={id}
            type="number"
            min={0}
            className={INPUT}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          />
        ) : (
          <output id={id} className="text-lg">
            {shown}
          </output>
        )
      }
    </Field>
  );
}

function Limits({ rules, onChange }: SectionProps) {
  const { insuredValueLimits } = rules;
  const limit = (role: keyof Rules['insuredValueLimits']) => ({
    isMoney: true,
    value: insuredValueLimits[role],
    onChange:
      onChange &&
      ((value: number | null) =>
        onChange({ ...rules, insuredValueLimits: { ...insuredValueLimits, [role]: value ?? 0 } })),
  });
  return (
    <section>
      <h2>Who can quote</h2>
      <p className="text-soft">
        By total insured value. Anything above the senior underwriter’s limit goes to the Chief
        Underwriting Officer. An exception to the guide always goes to a senior underwriter or
        above, whatever its size.
      </p>
      <NumberField label="Underwriter, up to" {...limit('underwriter')} />
      <NumberField label="Senior underwriter, up to" {...limit('senior')} />
    </section>
  );
}

function BuildingTypes({ rules, onChange }: SectionProps) {
  const setAccepted = (id: string, isAccepted: boolean) =>
    onChange?.({
      ...rules,
      buildingTypes: rules.buildingTypes.map((type) =>
        type.id === id ? { ...type, isAccepted } : type,
      ),
    });
  return (
    <section className="mt-8">
      <h2>Building types we accept</h2>
      <ul>
        {rules.buildingTypes.map(({ id, label, isAccepted }) => (
          <li key={id}>
            <label className="flex items-center gap-3 py-1.5">
              <input
                type="checkbox"
                className={RADIO}
                checked={isAccepted}
                disabled={!onChange}
                onChange={(e) => setAccepted(id, e.target.checked)}
              />
              {label}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

function States({ rules, onChange }: SectionProps) {
  const refused = Object.keys(STATE_NAMES).filter((state) => !rules.states.includes(state));
  const nameOf = (states: string[]) => states.map((state) => STATE_NAMES[state]).join(', ');
  if (!onChange) {
    return (
      <section className="mt-8">
        <h2>States we do not accept</h2>
        <p>{nameOf(refused) || 'None. Every state is accepted.'}</p>
      </section>
    );
  }
  const toggle = (state: string) =>
    onChange({
      ...rules,
      states: rules.states.includes(state)
        ? rules.states.filter((other) => other !== state)
        : [...rules.states, state],
    });
  return (
    <section className="mt-8">
      <h2>States we accept</h2>
      <ul className="grid grid-cols-2 gap-x-4 text-base sm:grid-cols-3">
        {Object.entries(STATE_NAMES).map(([state, name]) => (
          <li key={state}>
            <label className="flex items-center gap-2 py-1">
              <input
                type="checkbox"
                className={RADIO}
                checked={rules.states.includes(state)}
                onChange={() => toggle(state)}
              />
              {name}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Referrals({ rules, onChange }: SectionProps) {
  const count = (key: 'maxBuildingAgeYears' | 'repeatedClaimsCount' | 'claimsWindowYears') => ({
    value: rules[key],
    onChange: onChange && ((value: number | null) => onChange({ ...rules, [key]: value ?? 0 })),
  });
  return (
    <section className="mt-8">
      <h2>When to refer</h2>
      <NumberField label="Buildings older than, in years" {...count('maxBuildingAgeYears')} />
      <NumberField label="This many claims or more" {...count('repeatedClaimsCount')} />
      <NumberField
        label="Counting claims from the last, in years"
        {...count('claimsWindowYears')}
      />
    </section>
  );
}

function AppetiteTable({ rules, onChange }: SectionProps) {
  const setAppetite = (id: string, value: string) => {
    const appetite = AppetiteSchema.parse(value);
    const classes = rules.classes.map((c) => (c.id === id ? { ...c, appetite } : c));
    onChange?.({ ...rules, classes });
  };
  return (
    <section>
      <h2>Appetite by type of business</h2>
      <table className="w-full">
        <tbody className="divide-y divide-rule">
          {rules.classes.map(({ id, label, appetite }) => (
            <tr key={id}>
              <th scope="row" className="py-1.5 text-left font-medium">
                {label}
              </th>
              <td className="py-1.5">
                {onChange ? (
                  <select
                    aria-label={`Appetite for ${label}`}
                    className={INPUT}
                    value={appetite}
                    onChange={(e) => setAppetite(id, e.target.value)}
                  >
                    {AppetiteSchema.options.map((option) => (
                      <option key={option} value={option}>
                        {APPETITE_LABEL[option]}
                      </option>
                    ))}
                  </select>
                ) : (
                  APPETITE_LABEL[appetite]
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Editor({ view, canEdit }: { view: RulesView; canEdit: boolean }) {
  const [rules, setRules] = useState(view.rules);
  const [reason, setReason] = useState('');
  const save = useAction(() => api.put('rules', { rules, reason, basedOn: view.version }));
  const section = { rules, onChange: canEdit ? setRules : undefined };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className={COLUMNS}>
        <div>
          <Limits {...section} />
          <Referrals {...section} />
          <BuildingTypes {...section} />
        </div>
        <div>
          <AppetiteTable {...section} />
          <States {...section} />
        </div>
      </div>
      {canEdit && (
        <div className={`${SHEET} mt-6 max-w-155`}>
          <TextField
            label="Why you are changing the rules"
            minLength={10}
            value={reason}
            onChange={setReason}
          />
          <Problem error={save.error} />
          <button className={PRIMARY_BUTTON} disabled={save.isPending}>
            Save rules
          </button>
        </div>
      )}
    </form>
  );
}

export function RulesPage({ person }: { person: Person }) {
  const { data, error, refetch } = useQuery(rulesQuery);
  if (!data)
    return error ? <PageFailure error={error} onRetry={() => void refetch()} /> : <RulesSkeleton />;
  const canEdit = can(person.role, Permission.changeRules);
  return (
    <Page
      title="Rules"
      lead={
        canEdit
          ? 'The appetite guide and approval limits. Changes affect decisions at once. Files already prepared keep the checks they were given.'
          : 'The appetite guide and approval limits. Only the Chief Underwriting Officer can change them.'
      }
    >
      <Editor key={data.version} view={data} canEdit={canEdit} />
      <AccessTable role={person.role} />
      <h2 className="mt-8">Changes</h2>
      <ul className={BULLETS}>
        {data.history.map(({ version, reason, author, createdAt }) => (
          <li key={version}>
            <strong>Version {version}</strong> {reason}.{' '}
            <span className="text-soft">
              {author}, {when(createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
