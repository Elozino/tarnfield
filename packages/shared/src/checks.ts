import { LEVEL } from './authority.js';
import { numberOf } from './facts.js';
import { Action, type Check, CheckResult, type Finding, FindingKind } from './schemas/checks.js';
import { FinancialTrend, type PreparedFacts } from './schemas/facts.js';
import type { DecidingRole } from './schemas/people.js';
import { Appetite, type Rules } from './schemas/rules.js';

const usd = (amount: number) => `$${amount.toLocaleString('en-US')}`;

export const totalInsuredValue = ({ locations }: PreparedFacts) =>
  locations.reduce((sum, { facts }) => sum + (numberOf(facts.insuredValue) ?? 0), 0);

/** The appetite guide, applied by code. `today` is passed in so results can be repeated. */
export function runChecks(
  facts: PreparedFacts,
  findings: Finding[],
  rules: Rules,
  today: Date,
): Check[] {
  const checks: Check[] = [];
  const business = rules.classes.find(({ id }) => id === facts.classId)!;
  checks.push({
    id: 'business',
    label: 'Type of business',
    result:
      business.appetite === Appetite.wanted
        ? CheckResult.pass
        : business.appetite === Appetite.borderline
          ? CheckResult.refer
          : CheckResult.decline,
    detail:
      business.appetite === Appetite.wanted
        ? `${business.label} is a type of business Tarnfield wants.`
        : business.appetite === Appetite.borderline
          ? `${business.label} is borderline in the appetite guide.`
          : `${business.label} is on the list Tarnfield declines.`,
  });

  const year = today.getUTCFullYear();
  const old = facts.locations.filter((location) => {
    const built = numberOf(location.facts.yearBuilt);
    return built !== null && year - built > rules.maxBuildingAgeYears;
  });
  checks.push({
    id: 'buildings',
    label: 'Building age',
    result: old.length ? CheckResult.refer : CheckResult.pass,
    detail: old.length
      ? `${old.map((location) => `${location.name} (${location.facts.yearBuilt!.value})`).join(', ')}: more than ${rules.maxBuildingAgeYears} years old.`
      : `No building is more than ${rules.maxBuildingAgeYears} years old.`,
  });

  const cutoff = new Date(today);
  cutoff.setUTCFullYear(year - rules.claimsWindowYears);
  // A claim with a date we cannot read is counted: leaving it out could hide a pattern.
  const recent = facts.losses.filter((loss) => {
    const date = new Date(loss.date);
    return Number.isNaN(date.getTime()) || date >= cutoff;
  });
  checks.push({
    id: 'claims',
    label: 'Claims history',
    result: recent.length >= rules.repeatedClaimsCount ? CheckResult.refer : CheckResult.pass,
    detail: recent.length
      ? `${recent.length} ${recent.length === 1 ? 'claim' : 'claims'} in the last ${rules.claimsWindowYears} years. ${rules.repeatedClaimsCount} or more is a referral.`
      : `No claims in the last ${rules.claimsWindowYears} years.`,
  });

  const total = totalInsuredValue(facts);
  const stated = numberOf(facts.scalars.statedTotalValue);
  if (stated !== null) {
    const off = Math.abs(stated - total) > (total * rules.valueMismatchPercent) / 100;
    checks.push({
      id: 'values',
      label: 'Values add up',
      result: off ? CheckResult.refer : CheckResult.pass,
      detail: off
        ? `The broker states ${usd(stated)}, but the locations add up to ${usd(total)}.`
        : `The locations add up to ${usd(total)}, as stated.`,
    });
  }

  const trend = facts.scalars.financialTrend?.value;
  checks.push({
    id: 'financials',
    label: 'Financial health',
    result: !trend
      ? CheckResult.unknown
      : trend === FinancialTrend.declining
        ? CheckResult.refer
        : CheckResult.pass,
    detail: !trend
      ? 'The broker sent no financial history, so this is not assessed.'
      : `Revenue is ${trend}.`,
  });

  const start = facts.scalars.effectiveDate?.value;
  if (start) {
    const past = start < today.toISOString().slice(0, 10);
    checks.push({
      id: 'start',
      label: 'Start date',
      result: past ? CheckResult.refer : CheckResult.pass,
      detail: past
        ? `Cover is asked for from ${start}, which has passed.`
        : `Cover is asked for from ${start}.`,
    });
  }

  for (const [i, finding] of findings.entries()) {
    if (finding.kind === FindingKind.note) continue;
    checks.push({
      id: `finding-${i}`,
      label:
        finding.kind === FindingKind.conflict ? 'Conflicting information' : 'Suspicious content',
      result: CheckResult.refer,
      detail: finding.summary,
    });
  }
  return checks;
}

export const mustRefer = (checks: Check[]) =>
  checks.some(({ result }) => result === CheckResult.refer);
export const mustDecline = (checks: Check[]) =>
  checks.some(({ result }) => result === CheckResult.decline);

/**
 * The rules have the last word over the agent. It may be more cautious than they are, never less.
 */
export function boundRecommendation(agent: Action, checks: Check[]): Action {
  if (mustDecline(checks)) return Action.decline;
  if (mustRefer(checks) && agent === Action.quote) return Action.refer;
  return agent;
}

/**
 * Whether a decision goes along with the recommendation. Passing up a file you may not quote is not
 * disagreement, and neither is a senior person deciding a file that was recommended for referral.
 */
export function followsAdvice(
  decision: { action: Action; role: DecidingRole },
  advice: { recommendation: Action; requiredRole: DecidingRole },
): boolean {
  if (decision.action === advice.recommendation) return true;
  if (decision.action === CheckResult.refer)
    return (
      advice.recommendation === Action.quote && LEVEL[decision.role] < LEVEL[advice.requiredRole]
    );
  return (
    advice.recommendation === CheckResult.refer &&
    LEVEL[decision.role] >= LEVEL[advice.requiredRole]
  );
}
