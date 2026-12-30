import { LEVEL } from './authority.js';
import { numberOf } from './facts.js';
import { Action, type Check, CheckResult, type Finding, FindingKind } from './schemas/checks.js';
import { FinancialTrend, type PreparedFacts } from './schemas/facts.js';
import type { DecidingRole } from './schemas/people.js';
import { Appetite, type Rules } from './schemas/rules.js';

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

export const totalInsuredValue = (p: PreparedFacts) =>
  p.locations.reduce((sum, l) => sum + (numberOf(l.facts.insuredValue) ?? 0), 0);

/** The appetite guide, applied by code. `today` is passed in so results can be repeated. */
export function runChecks(
  p: PreparedFacts,
  findings: Finding[],
  rules: Rules,
  today: Date,
): Check[] {
  const checks: Check[] = [];
  const cls = rules.classes.find((c) => c.id === p.classId)!;
  checks.push({
    id: 'business',
    label: 'Type of business',
    result:
      cls.appetite === Appetite.wanted
        ? CheckResult.pass
        : cls.appetite === Appetite.borderline
          ? CheckResult.refer
          : CheckResult.decline,
    detail:
      cls.appetite === Appetite.wanted
        ? `${cls.label} is a type of business Tarnfield wants.`
        : cls.appetite === Appetite.borderline
          ? `${cls.label} is borderline in the appetite guide.`
          : `${cls.label} is on the list Tarnfield declines.`,
  });

  const year = today.getUTCFullYear();
  const old = p.locations.filter((l) => {
    const built = numberOf(l.facts.yearBuilt);
    return built !== null && year - built > rules.maxBuildingAgeYears;
  });
  checks.push({
    id: 'buildings',
    label: 'Building age',
    result: old.length ? CheckResult.refer : CheckResult.pass,
    detail: old.length
      ? `${old.map((l) => `${l.name} (${l.facts.yearBuilt!.value})`).join(', ')}: more than ${rules.maxBuildingAgeYears} years old.`
      : `No building is more than ${rules.maxBuildingAgeYears} years old.`,
  });

  const cutoff = new Date(today);
  cutoff.setUTCFullYear(year - rules.claimsWindowYears);
  // A claim with a date we cannot read is counted: leaving it out could hide a pattern.
  const recent = p.losses.filter((l) => {
    const d = new Date(l.date);
    return Number.isNaN(d.getTime()) || d >= cutoff;
  });
  checks.push({
    id: 'claims',
    label: 'Claims history',
    result: recent.length >= rules.repeatedClaimsCount ? CheckResult.refer : CheckResult.pass,
    detail: recent.length
      ? `${recent.length} ${recent.length === 1 ? 'claim' : 'claims'} in the last ${rules.claimsWindowYears} years. ${rules.repeatedClaimsCount} or more is a referral.`
      : `No claims in the last ${rules.claimsWindowYears} years.`,
  });

  const total = totalInsuredValue(p);
  const stated = numberOf(p.scalars.statedTotalValue);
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

  const trend = p.scalars.financialTrend?.value;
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

  const start = p.scalars.effectiveDate?.value;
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

  for (const [i, f] of findings.entries()) {
    if (f.kind === FindingKind.note) continue;
    checks.push({
      id: `finding-${i}`,
      label: f.kind === FindingKind.conflict ? 'Conflicting information' : 'Suspicious content',
      result: CheckResult.refer,
      detail: f.summary,
    });
  }
  return checks;
}

export const mustRefer = (checks: Check[]) => checks.some((c) => c.result === CheckResult.refer);
export const mustDecline = (checks: Check[]) =>
  checks.some((c) => c.result === CheckResult.decline);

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
  d: { action: Action; role: DecidingRole },
  advice: { recommendation: Action; requiredRole: DecidingRole },
): boolean {
  if (d.action === advice.recommendation) return true;
  if (d.action === CheckResult.refer)
    return advice.recommendation === Action.quote && LEVEL[d.role] < LEVEL[advice.requiredRole];
  return advice.recommendation === CheckResult.refer && LEVEL[d.role] >= LEVEL[advice.requiredRole];
}
