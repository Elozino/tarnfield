import {
  type Fact,
  FIELD_LABEL,
  type Gap,
  LossHistory,
  type LocationField,
  type PreparedFacts,
  REQUIRED_LOCATION,
  REQUIRED_SCALARS,
  type ScalarField,
} from './schemas/facts.js';

export const scalarPath = (field: ScalarField): string => field;
export const locationPath = (name: string, field: LocationField) => `location:${name}:${field}`;

export function allFacts(facts: PreparedFacts): Fact[] {
  return [
    ...Object.values(facts.scalars),
    ...facts.locations.flatMap((location) => Object.values(location.facts)),
  ].filter((fact): fact is Fact => fact !== undefined);
}

export const numberOf = (fact: Fact | undefined): number | null => {
  if (!fact) return null;
  const value = Number(fact.value);
  return Number.isFinite(value) ? value : null;
};

/** What a broker still has to send. Used for the completeness check and the public checklist. */
export function findGaps(facts: PreparedFacts): Gap[] {
  const gaps: Gap[] = REQUIRED_SCALARS.filter((field) => !facts.scalars[field]).map((field) => ({
    path: scalarPath(field),
    label: FIELD_LABEL[field],
  }));
  if (facts.locations.length === 0)
    gaps.push({ path: 'locations', label: 'A schedule of locations and values' });
  for (const location of facts.locations) {
    for (const field of REQUIRED_LOCATION) {
      if (!location.facts[field])
        gaps.push({
          path: locationPath(location.name, field),
          label: `${FIELD_LABEL[field]} for ${location.name}`,
        });
    }
  }
  if (facts.lossHistory === LossHistory.not_provided) {
    gaps.push({
      path: 'lossHistory',
      label: 'Claims history for the last five years, or confirmation of none',
    });
  }
  return gaps;
}
