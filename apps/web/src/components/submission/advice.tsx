import {
  allFacts,
  type CheckResult,
  type DecidingRole,
  type Preparation,
  type Reason,
  ROLE_LABEL,
} from '@tarnfield/shared';
import { Link } from 'react-router';
import { usd } from '@/lib/format';
import { SOURCE_BUTTON, TEXT_LINK } from '../buttons';
import { ARRIVES, BULLETS, Notice, Sheet, SHEET } from '../frame';
import { Verdict } from '../labels';
import { type ShowSource, sourceOf } from './source';

const RESULT: Record<CheckResult, { label: string; className: string }> = {
  pass: { label: 'Fine', className: 'text-quote' },
  refer: { label: 'Refer', className: 'text-refer' },
  decline: { label: 'Decline', className: 'text-decline' },
  unknown: { label: 'Not known', className: 'text-soft' },
};

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-sm text-soft">{label}</dt>
    <dd className="text-xl tracking-[-0.01em]">{value}</dd>
  </div>
);

/** Reasons, each with a way to the passage it rests on. */
function Reasons({
  reasons,
  preparation,
  onShow,
}: {
  reasons: Reason[];
  preparation: Preparation;
  onShow: ShowSource;
}) {
  const facts = new Map(allFacts(preparation.facts).map((fact) => [fact.path, fact]));
  return (
    <ul className={BULLETS}>
      {reasons.map(({ text, basis }) => (
        <li key={text}>
          {text}{' '}
          {basis.map((path) => {
            const fact = facts.get(path);
            const source = sourceOf(fact);
            return (
              source && (
                <button
                  key={path}
                  className={`${SOURCE_BUTTON} mr-1`}
                  onClick={() => onShow(source)}
                >
                  {fact?.label}
                </button>
              )
            );
          })}
        </li>
      ))}
    </ul>
  );
}

/** What the agents recommend and why. */
export function Advice({
  preparation,
  requiredRole,
  onShow,
}: {
  preparation: Preparation;
  requiredRole: DecidingRole | null;
  onShow: ShowSource;
}) {
  const { recommendation, agentRecommendation, reasons, concerns } = preparation;
  if (!recommendation || !requiredRole) return null;
  return (
    <section className={`${SHEET} ${ARRIVES}`}>
      <h2>
        The agents recommend <Verdict action={recommendation} />
      </h2>
      <p>{preparation.summary}</p>
      {agentRecommendation !== recommendation && (
        <Notice>
          The agent said {agentRecommendation}. The rules changed it to {recommendation}.
        </Notice>
      )}
      <dl className="my-5 flex flex-wrap justify-between gap-x-8 gap-y-3 border-y border-rule py-4">
        <Figure label="Insured value" value={usd(preparation.insuredValue)} />
        <Figure label="Who can decide" value={ROLE_LABEL[requiredRole]} />
      </dl>
      <h3>Why</h3>
      <Reasons reasons={reasons} preparation={preparation} onShow={onShow} />
      {concerns.length > 0 && (
        <>
          <h3>Look at</h3>
          <Reasons reasons={concerns} preparation={preparation} onShow={onShow} />
        </>
      )}
    </section>
  );
}

/** The appetite guide, rule by rule, then what the Checking agent found. */
export function Checks({
  preparation: { checks, findings },
  onShow,
}: {
  preparation: Preparation;
  onShow: ShowSource;
}) {
  return (
    <Sheet
      title="Checks against the appetite guide"
      aside={
        <Link to="/rules" className={TEXT_LINK}>
          See the guide
        </Link>
      }
    >
      <ul className="divide-y divide-rule">
        {checks.map(({ id, label, result, detail }) => (
          <li key={id} className="grid grid-cols-[88px_1fr] py-2.5">
            <span className={RESULT[result].className}>{RESULT[result].label}</span>
            <span>
              <strong className="block">{label}</strong>
              <span className="text-ink-soft">{detail}</span>
            </span>
          </li>
        ))}
      </ul>
      {findings.length > 0 && (
        <>
          <h3>Found by the Checking agent</h3>
          <ul className={BULLETS}>
            {findings.map(({ summary, documentId, quote, proven }) => (
              <li key={summary}>
                {summary}{' '}
                {proven ? (
                  <button className={SOURCE_BUTTON} onClick={() => onShow({ documentId, quote })}>
                    Show source
                  </button>
                ) : (
                  <span className="text-soft">Its quote was not found in the documents.</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
