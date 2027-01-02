import {
  Action,
  type Authority,
  type DecidingRole,
  DecidingRoleSchema,
  followsAdvice,
  guideResult,
  type GuideResult,
  isDecidingRole,
  LEVEL,
  NOTICE,
  type Person,
  type Preparation,
  ROLE_LABEL,
  rolesAbove,
  type SubmissionDetail,
  withDesk,
} from '@tarnfield/shared';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ACTION_LABEL } from '@/lib/format';
import { useAction } from '@/lib/queries';
import { PRIMARY_BUTTON } from '../buttons';
import { Field, INPUT, RADIO, TextField } from '../form';
import { ARRIVES, delay, Notice, Problem, Sheet, SHEET } from '../frame';

/** The two decisions that close a file. */
type ClosingAction = keyof Authority;

const CHOICE: Record<Action, string> = {
  quote: 'has-checked:bg-quote-tint has-checked:border-quote',
  refer: 'has-checked:bg-refer-tint has-checked:border-refer',
  decline: 'has-checked:bg-decline-tint has-checked:border-decline',
};

/** Why this file is not theirs to quote. */
const WHY_NOT: Record<GuideResult, string> = {
  fits: 'The insured value is above your limit.',
  refer: 'This file has a reason to refer, so it goes to someone more senior, whatever its size.',
  decline: 'This is a type of business the guide declines.',
};

/** What to pick at first. Nothing, when a senior person has to weigh up a referred file. */
function startingAction(
  { recommendation }: Preparation,
  canClose: (action: ClosingAction) => boolean,
): Action | null {
  if (recommendation === Action.decline || recommendation === Action.quote) {
    return canClose(recommendation) ? recommendation : Action.refer;
  }
  return canClose(Action.quote) ? null : Action.refer;
}

/** Deciding also approves this email, so it is here to be read first. */
const EmailToBroker = ({
  submission,
  action,
}: {
  submission: SubmissionDetail;
  action: Action;
}) => {
  const { subject, body } = NOTICE[action](submission.insuredName);
  return (
    <details className="mb-4 rounded-card bg-ground px-4 py-3">
      <summary className="cursor-pointer">
        Read the email this sends to {submission.brokerName}
      </summary>
      <p className="mt-3 mb-1 font-medium">{subject}</p>
      <p className="mb-0 whitespace-pre-wrap">{body}</p>
    </details>
  );
};

function DecisionForm({
  submission,
  preparation,
  role,
  authority,
}: {
  submission: SubmissionDetail;
  preparation: Preparation;
  role: DecidingRole;
  authority: Authority;
}) {
  const { recommendation, checks } = preparation;
  // Only to help: the server checks again, and it has the last word.
  const canClose = (closing: ClosingAction) => LEVEL[role] >= LEVEL[authority[closing]];
  const above = rolesAbove(role);
  const [action, setAction] = useState(() => startingAction(preparation, canClose));
  const [premium, setPremium] = useState('');
  const [referTo, setReferTo] = useState(canClose(Action.quote) ? above[0] : authority.quote);
  const [reason, setReason] = useState('');

  const isTooMuch = action !== null && action !== Action.refer && !canClose(action);
  const goesAgainst =
    action && recommendation && !followsAdvice({ action, role }, { recommendation, authority });
  const decide = useAction(() =>
    api.post(`submissions/${submission.id}/decisions`, {
      preparationId: preparation.id,
      action,
      reason,
      ...(action === Action.quote && { premium: Number(premium.replaceAll(/[$,\s]/g, '')) }),
      ...(action === Action.refer && { referTo }),
    }),
  );
  const options = above.length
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
      {!canClose(Action.quote) && (
        <p className="text-soft">
          {WHY_NOT[guideResult(checks)]} Only the {ROLE_LABEL[authority.quote]} can quote it
          {submission.desk === authority.quote && role !== submission.desk
            ? ', and it is already in their queue. Refer it to add your reason.'
            : '.'}
        </p>
      )}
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
      {isTooMuch && (
        <Notice>
          This {action} needs the {ROLE_LABEL[authority[action]]}. Choose Refer to pass it up.
        </Notice>
      )}
      {action === Action.quote && !isTooMuch && (
        <TextField
          label="Annual premium"
          hint="The price you worked out. It goes to the policy system with your decision."
          value={premium}
          onChange={setPremium}
        />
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
      {action && !isTooMuch && <EmailToBroker submission={submission} action={action} />}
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
  const { authority } = submission;
  if (!authority || !isDecidingRole(role) || LEVEL[role] < LEVEL[holder]) {
    return (
      <Sheet title="Decision">
        <p className="mb-0">{withDesk(submission.desk).replace('With', 'This file is with')}.</p>
      </Sheet>
    );
  }
  return (
    <DecisionForm
      submission={submission}
      preparation={preparation}
      role={role}
      authority={authority}
    />
  );
}
