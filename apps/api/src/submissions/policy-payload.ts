import type { Action, Person } from '@tarnfield/shared';
import type { preparations, submissions } from '../database/schema.js';

/** What the policy system receives once a person has quoted or declined. */
export function policyPayload(
  submission: typeof submissions.$inferSelect,
  preparation: typeof preparations.$inferSelect,
  decision: { person: Person; action: Action; premium: number | null },
) {
  const { scalars, locations, losses } = preparation.facts;
  return {
    reference: `TCI-${submission.number}`,
    insured: scalars.insuredName?.value ?? null,
    business: scalars.businessDescription?.value ?? null,
    startDate: scalars.effectiveDate?.value ?? null,
    annualRevenue: scalars.annualRevenue?.value ?? null,
    insuredValue: preparation.insuredValue,
    claims: losses.length,
    broker: submission.brokerName,
    locations: locations.map(({ name, facts }) => ({
      name,
      address: facts.address?.value,
      value: facts.insuredValue?.value,
      yearBuilt: facts.yearBuilt?.value,
    })),
    decision: decision.action,
    premium: decision.premium,
    decidedBy: decision.person.name,
  };
}
