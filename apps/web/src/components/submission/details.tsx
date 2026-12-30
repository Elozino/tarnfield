import {
  allFacts,
  type Fact,
  FactStatus,
  type Field,
  FIELD_LABEL,
  LocationFieldSchema,
  locationPath,
  LossHistory,
  type Preparation,
  REQUIRED_LOCATION,
  REQUIRED_SCALARS,
  ScalarField,
  ScalarFieldSchema,
} from '@tarnfield/shared';
import { type ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { factValue } from '@/lib/format';
import { useAction } from '@/lib/queries';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, SOURCE_BUTTON } from '../buttons';
import { INPUT, TextField } from '../form';
import { Problem, Sheet } from '../frame';
import { type ShowSource, sourceOf } from './source';

const REQUIRED: readonly Field[] = [...REQUIRED_SCALARS, ...REQUIRED_LOCATION];

const Row = ({
  name,
  proof,
  suspect = false,
  children,
}: {
  name: string;
  proof: ReactNode;
  suspect?: boolean;
  children: ReactNode;
}) => (
  <tr className={`align-top ${suspect ? 'bg-refer-tint' : ''}`}>
    <th scope="row" className="w-1/3 py-2 pr-3 text-left font-normal text-soft">
      {name}
    </th>
    <td className="py-2 pr-3">{children}</td>
    <td className="w-1/4 py-2 text-right text-sm text-soft">{proof}</td>
  </tr>
);

const Table = ({ caption, children }: { caption?: string; children: ReactNode }) => (
  <div className="mb-4 overflow-x-auto">
    <table className="w-full">
      {caption && <caption className="pb-1 text-left font-medium">{caption}</caption>}
      <tbody className="divide-y divide-rule border-t border-rule">{children}</tbody>
    </table>
  </div>
);

function Proof({ fact, onShow }: { fact: Fact | undefined; onShow: ShowSource }) {
  if (fact?.status === FactStatus.confirmed) return `Checked by ${fact.confirmedBy}`;
  if (fact?.status === FactStatus.unproven) return 'Not found in the documents';
  const source = sourceOf(fact);
  return (
    source && (
      <button className={SOURCE_BUTTON} onClick={() => onShow(source)}>
        Show source
      </button>
    )
  );
}

/** Every value the decision rests on, where it came from, and a way for a person to fix it. */
export function Details({
  submissionId,
  preparation: { facts },
  canEdit,
  onShow,
}: {
  submissionId: string;
  preparation: Preparation;
  canEdit: boolean;
  onShow: ShowSource;
}) {
  const unproven = allFacts(facts).filter((fact) => fact.status === FactStatus.unproven);
  const [isEditing, setIsEditing] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const close = () => {
    setIsEditing(false);
    setValues({});
    setReason('');
  };
  const save = useAction(() => {
    // Leaving a doubtful value as it is, and saving, is a person saying it is right.
    const confirmed = Object.fromEntries(unproven.map(({ path, value }) => [path, value]));
    const items = Object.entries({ ...confirmed, ...values })
      .filter(([, value]) => value.trim())
      .map(([path, value]) => ({ path, value }));
    return api.post(`submissions/${submissionId}/corrections`, { items, reason });
  }, close);

  const row = (path: string, field: Field, fact: Fact | undefined, place = '') => (
    <Row
      key={path}
      name={FIELD_LABEL[field]}
      suspect={fact?.status === FactStatus.unproven}
      proof={<Proof fact={fact} onShow={onShow} />}
    >
      {fact ? (
        factValue(fact)
      ) : (
        <span className="text-soft">{REQUIRED.includes(field) ? 'Missing' : 'Not given'}</span>
      )}
      {isEditing && (
        <input
          aria-label={`New value for ${FIELD_LABEL[field]}${place}`}
          placeholder={field === ScalarField.effectiveDate ? 'YYYY-MM-DD' : undefined}
          className={`${INPUT} mt-1.5`}
          value={values[path] ?? ''}
          onChange={(e) => setValues({ ...values, [path]: e.target.value })}
        />
      )}
    </Row>
  );

  return (
    <Sheet
      title="Details"
      aside={
        canEdit &&
        !isEditing && (
          <button className={SECONDARY_BUTTON} onClick={() => setIsEditing(true)}>
            {unproven.length > 0 ? 'Check these values' : 'Correct a value'}
          </button>
        )
      }
    >
      <Table>
        {ScalarFieldSchema.options.map((field) => row(field, field, facts.scalars[field]))}
      </Table>
      {facts.locations.map(({ name, facts: place }) => (
        <Table key={name} caption={name}>
          {LocationFieldSchema.options.map((field) =>
            row(locationPath(name, field), field, place[field], `, ${name}`),
          )}
        </Table>
      ))}
      <Table caption="Claims">
        {facts.losses.map((loss) => (
          <Row
            key={loss.quote}
            name={loss.date}
            suspect={!loss.proven}
            proof={
              loss.proven ? (
                <button className={SOURCE_BUTTON} onClick={() => onShow(loss)}>
                  Show source
                </button>
              ) : (
                'Not found in the documents'
              )
            }
          >
            {loss.kind}, {loss.amount}
          </Row>
        ))}
        {facts.losses.length === 0 && (
          <tr>
            <td className="py-2">
              {facts.lossHistory === LossHistory.stated_none
                ? 'The broker states there were none.'
                : 'No claims history was sent.'}
            </td>
          </tr>
        )}
      </Table>
      {isEditing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <TextField
            label="Where the values come from"
            hint={
              unproven.length > 0
                ? 'Values you leave as they are will be marked as checked by you.'
                : 'Fill in only the values that need to change.'
            }
            minLength={10}
            value={reason}
            onChange={setReason}
          />
          <Problem error={save.error} />
          <div className="flex gap-2">
            <button className={PRIMARY_BUTTON} disabled={save.isPending}>
              Save values
            </button>
            <button type="button" className={SECONDARY_BUTTON} onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
