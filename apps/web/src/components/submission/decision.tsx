import {
  Action,
  type DecidingRole,
  DecidingRoleSchema,
  followsAdvice,
  isDecidingRole,
  LEVEL,
  mustRefer,
  type Person,
  type Preparation,
  ROLE_LABEL,
  roleForQuote,
  rolesAbove,
  type SubmissionDetail,
} from '@tarnfield/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ACTION_LABEL, usd } from '@/lib/format';
import { rulesQuery, useAction } from '@/lib/queries';
import { PRIMARY_BUTTON } from '../buttons';
import { Field, INPUT, RADIO, TextField } from '../form';
import { ARRIVES, delay, Notice, Problem, Sheet, SHEET } from '../frame';

const CHOICE: Record<Action, string> = {
  quote: 'has-checked:bg-quote-tint has-checked:border-quote',
  refer: 'has-checked:bg-refer-tint has-checked:border-refer',
  decline: 'has-checked:bg-decline-tint has-checked:border-decline',
};

/** What to pick at first. Nothing, when a senior person has to weigh up a referred file. */
function startingAction(role: DecidingRole, { recommendation }: Preparation, needed: DecidingRole) {
  if (recommendation === Action.decline) return Action.decline;
  if (LEVEL[role] < LEVEL[needed]) return Action.refer;
  return recommendation === Action.quote ? Action.quote : null;
}

function DecisionForm({
  submission,
  preparation,
  role,
}: {
  submission: SubmissionDetail;
  preparation: Preparation;
  role: DecidingRole;
}) {
  const { data } = useQuery(rulesQuery);
  const needed = preparation.requiredRole ?? role;
  const above = rolesAbove(role);
  const [action, setAction] = useState<Action | null>(() =>
    startingAction(role, preparation, needed),
  );
  const [premium, setPremium] = useState(String(preparation.indicativePremium ?? ''));
  const [referTo, setReferTo] = useState(LEVEL[needed] > LEVEL[role] ? needed : above[0]);
  const [reason, setReason] = useState('');

  const amount = Number(premium.replaceAll(/[$,\s]/g, ''));
  const approver =
    data && amount > 0
      ? roleForQuote(
          {
            premium: amount,
            insuredValue: preparation.insuredValue,
            mustRefer: mustRefer(preparation.checks),
          },
          data.rules,
        )
      : null;
  // Only to help: the server checks again, and it has the last word.
  const isTooMuch = action === Action.quote && approver !== null && LEVEL[role] < LEVEL[approver];
  const { recommendation } = preparation;
  const goesAgainst =
    action &&
    recommendation &&
    !followsAdvice({ action, role }, { recommendation, requiredRole: needed });

  const decide = useAction(() =>
    api.post(`submissions/${submission.id}/decisions`, {
      preparationId: preparation.id,
      action,
      reason,
      ...(action === Action.quote && { premium: amount }),
      ...(action === Action.refer && { referTo }),
    }),
  );
  const options =
    above.length > 0
      ? [Action.quote, Action.refer, Action.decline]
      : [Action.quote, Action.decline];

  return (
    <form
      className={`${SHEET} ${ARRIVES} inset-ring-ink!`}
      style={delay(1)}
      onSubmit={(e) => {
        e.preventDefault();
        decide.mutate();
      }}
    >
      <h2>Your decision</h2>
      <fieldset className="mb-4 grid gap-2 sm:auto-cols-fr sm:grid-flow-col">
        <legend className="sr-only">Decision</legend>
        {options.map((option) => (
          <label
            key={option}
            className={`flex cursor-pointer items-center gap-2.5 rounded-card border border-control px-3.5 py-2.5 ${CHOICE[option]}`}
          >
            <input
              type="radio"
              name="action"
              className={RADIO}
              checked={action === option}
              onChange={() => setAction(option)}
            />
            {ACTION_LABEL[option]}
          </label>
        ))}
      </fieldset>
      {action === Action.quote && (
        <TextField
          label="Annual premium"
          hint={`The indicative premium is ${usd(preparation.indicativePremium)}.`}
          value={premium}
          onChange={setPremium}
        />
      )}
      {isTooMuch && (
        <Notice>This quote needs the {ROLE_LABEL[approver]}. Choose Refer to pass it up.</Notice>
      )}
      {action === Action.refer && (
        <Field label="Refer to">
          {(id) => (
            <select
              id={id}
              className={INPUT}
              value={referTo}
              onChange={(e) => setReferTo(DecidingRoleSchema.parse(e.target.value))}
            >
              {above.map((option) => (
                <option key={option} value={option}>
                  {ROLE_LABEL[option]}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <TextField
        label="Reason"
        hint="Kept in the record. The broker does not see it."
        rows={4}
        minLength={10}
        value={reason}
        onChange={setReason}
      />
      {goesAgainst && (
        <p className="text-soft">
          This differs from the recommendation, which was to {recommendation}. The record will show
          that.
        </p>
      )}
      <Problem error={decide.error} />
      <button className={PRIMARY_BUTTON} disabled={decide.isPending || isTooMuch || !action}>
        {action ? `${ACTION_LABEL[action]} ${submission.insuredName}` : 'Choose a decision'}
      </button>
    </form>
  );
}

/** The decision, for whoever holds the file. Everyone else is told who does. */
export function Decision({
  submission,
  preparation,
  person: { role },
}: {
  submission: SubmissionDetail;
  preparation: Preparation;
  person: Person;
}) {
  const holder = submission.assignedRole;
  if (!isDecidingRole(role) || LEVEL[role] < LEVEL[holder]) {
    return (
      <Sheet title="Decision">
        <p className="mb-0">This file is with the {ROLE_LABEL[holder]}.</p>
      </Sheet>
    );
  }
  return <DecisionForm submission={submission} preparation={preparation} role={role} />;
}
