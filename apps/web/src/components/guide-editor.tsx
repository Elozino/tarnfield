import {
  type Appetite,
  AppetiteSchema,
  type Rules,
  type RulesView,
  STATE_NAMES,
} from '@tarnfield/shared';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction } from '@/lib/queries';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './buttons';
import { Field, INPUT, RADIO, TextField } from './form';
import { COLUMNS, Problem, SHEET } from './frame';

const APPETITE_LABEL: Record<Appetite, string> = {
  wanted: 'Wanted',
  borderline: 'Refer',
  declined: 'Decline',
};

interface SectionProps {
  rules: Rules;
  onChange: (rules: Rules) => void;
}

const NumberField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) => (
  <Field label={label}>
    {(id) => (
      <input
        id={id}
        type="number"
        min={0}
        step="any"
        className={INPUT}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    )}
  </Field>
);

function Limits({ rules, onChange }: SectionProps) {
  const { insuredValueLimits } = rules;
  const limit = (role: keyof Rules['insuredValueLimits']) => ({
    value: insuredValueLimits[role],
    onChange: (value: number) =>
      onChange({ ...rules, insuredValueLimits: { ...insuredValueLimits, [role]: value } }),
  });
  return (
    <section>
      <h3>Limits, in dollars of insured value</h3>
      <NumberField label="Underwriter, up to" {...limit('underwriter')} />
      <NumberField label="Senior underwriter, up to" {...limit('senior')} />
    </section>
  );
}

function BuildingTypes({ rules, onChange }: SectionProps) {
  const setAccepted = (id: string, isAccepted: boolean) =>
    onChange({
      ...rules,
      buildingTypes: rules.buildingTypes.map((type) =>
        type.id === id ? { ...type, isAccepted } : type,
      ),
    });
  return (
    <section className="mt-8">
      <h3>Building types we accept</h3>
      <ul>
        {rules.buildingTypes.map(({ id, label, isAccepted }) => (
          <li key={id}>
            <label className="flex items-center gap-3 py-1.5">
              <input
                type="checkbox"
                className={RADIO}
                checked={isAccepted}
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
  const toggle = (state: string) =>
    onChange({
      ...rules,
      states: rules.states.includes(state)
        ? rules.states.filter((other) => other !== state)
        : [...rules.states, state],
    });
  return (
    <section className="mt-8">
      <h3>States we accept</h3>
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
  const number = (
    key:
      'maxBuildingAgeYears' | 'repeatedClaimsCount' | 'claimsWindowYears' | 'valueMismatchPercent',
  ) => ({
    value: rules[key],
    onChange: (value: number) => onChange({ ...rules, [key]: value }),
  });
  return (
    <section className="mt-8">
      <h3>Reasons to refer</h3>
      <NumberField label="Buildings older than, in years" {...number('maxBuildingAgeYears')} />
      <NumberField label="This many claims or more" {...number('repeatedClaimsCount')} />
      <NumberField
        label="Counting claims from the last, in years"
        {...number('claimsWindowYears')}
      />
      <NumberField
        label="Values that differ by more than, in percent"
        {...number('valueMismatchPercent')}
      />
    </section>
  );
}

function AppetiteTable({ rules, onChange }: SectionProps) {
  const setAppetite = (id: string, value: string) => {
    const appetite = AppetiteSchema.parse(value);
    const classes = rules.classes.map((business) =>
      business.id === id ? { ...business, appetite } : business,
    );
    onChange({ ...rules, classes });
  };
  return (
    <section>
      <h3>Types of business</h3>
      <table className="w-full">
        <tbody className="divide-y divide-rule">
          {rules.classes.map(({ id, label, appetite }) => (
            <tr key={id}>
              <th scope="row" className="py-1.5 text-left font-medium">
                {label}
              </th>
              <td className="py-1.5">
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
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Where the chief changes the guide. Every save is a new version, with a reason. */
export function GuideEditor({ view, onClose }: { view: RulesView; onClose: () => void }) {
  const [rules, setRules] = useState(view.rules);
  const [reason, setReason] = useState('');
  const save = useAction(() => api.put('rules', { rules, reason, basedOn: view.version }), onClose);
  const section = { rules, onChange: setRules };
  return (
    <form
      className={`${SHEET} mb-10`}
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h2>Change the guide</h2>
      <p className="text-soft">
        A change affects decisions at once. Files already prepared keep the checks they were given.
      </p>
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
      <div className="mt-8 max-w-155">
        <TextField
          label="Why you are changing it"
          minLength={10}
          value={reason}
          onChange={setReason}
        />
        <Problem error={save.error} />
        <div className="flex gap-2">
          <button className={PRIMARY_BUTTON} disabled={save.isPending}>
            Save as a new version
          </button>
          <button type="button" className={SECONDARY_BUTTON} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}
