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

export const scalarPath = (f: ScalarField) => f as string;
export const locationPath = (name: string, f: LocationField) => `location:${name}:${f}`;

export function allFacts(p: PreparedFacts): Fact[] {
  return [
    ...Object.values(p.scalars),
    ...p.locations.flatMap((l) => Object.values(l.facts)),
  ].filter((f): f is Fact => f !== undefined);
}

export const numberOf = (fact: Fact | undefined): number | null => {
  if (!fact) return null;
  const n = Number(fact.value);
  return Number.isFinite(n) ? n : null;
};

/** What a broker still has to send. Used for the completeness check and the public checklist. */
export function findGaps(p: PreparedFacts): Gap[] {
  const gaps: Gap[] = REQUIRED_SCALARS.filter((f) => !p.scalars[f]).map((f) => ({
    path: scalarPath(f),
    label: FIELD_LABEL[f],
  }));
  if (p.locations.length === 0)
    gaps.push({ path: 'locations', label: 'A schedule of locations and values' });
  for (const l of p.locations) {
    for (const f of REQUIRED_LOCATION) {
      if (!l.facts[f])
        gaps.push({ path: locationPath(l.name, f), label: `${FIELD_LABEL[f]} for ${l.name}` });
    }
  }
  if (p.lossHistory === LossHistory.not_provided) {
    gaps.push({
      path: 'lossHistory',
      label: 'Claims history for the last five years, or confirmation of none',
    });
  }
  return gaps;
}
