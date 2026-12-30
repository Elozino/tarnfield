import { describe, expect, it } from 'vitest';
import {
  followsAdvice,
  assembleFacts,
  boundRecommendation,
  cleanValue,
  DEFAULT_RULES,
  type Extraction,
  findGaps,
  indicativePremium,
  mustRefer,
  numbersIn,
  quoteIsIn,
  roleForPremium,
  roleForQuote,
  RulesSchema,
  runChecks,
} from './index.js';

const today = new Date('2026-12-30T00:00:00Z');
const doc = (content: string, id = 'd1', createdAt = '2026-12-30T09:00:00.000Z') => ({
  id,
  content,
  createdAt,
});

describe('approval ladder', () => {
  it.each([
    [1, 'underwriter'],
    [100_000, 'underwriter'],
    [100_000.01, 'manager'],
    [250_000, 'manager'],
    [250_001, 'cuo'],
    [5_000_000, 'cuo'],
    [5_000_001, 'board'],
  ])('$%d needs %s', (premium, role) => expect(roleForPremium(premium, DEFAULT_RULES)).toBe(role));

  it('raises a small quote to a manager when a referral rule fired', () => {
    expect(roleForQuote({ premium: 10, insuredValue: 1, mustRefer: true }, DEFAULT_RULES)).toBe(
      'manager',
    );
  });
  it('never lowers a level because of a referral', () => {
    expect(
      roleForQuote({ premium: 300_000, insuredValue: 1, mustRefer: true }, DEFAULT_RULES),
    ).toBe('cuo');
  });
  it('applies the insured value limit only when it is set', () => {
    const q = { premium: 10, insuredValue: 60e6, mustRefer: false };
    expect(roleForQuote(q, DEFAULT_RULES)).toBe('underwriter');
    expect(roleForQuote(q, { ...DEFAULT_RULES, insuredValueLimit: 50e6 })).toBe('manager');
  });
  it('refuses limits that are out of order', () => {
    const bad = {
      ...DEFAULT_RULES,
      premiumLimits: { underwriter: 300_000, manager: 250_000, cuo: 5e6 },
    };
    expect(RulesSchema.safeParse(bad).success).toBe(false);
    expect(RulesSchema.safeParse(DEFAULT_RULES).success).toBe(true);
  });
  it('works out the indicative premium', () => {
    expect(
      indicativePremium(
        { classId: 'printing', insuredValue: 18.4e6, revenue: 12e6 },
        DEFAULT_RULES,
      ),
    ).toBe(70_800);
  });
});

describe('proving facts against documents', () => {
  it('reads money the way brokers write it', () => {
    expect(numbersIn('$7.2m')).toEqual([7_200_000]);
    expect(numbersIn('USD 7,200,000 and 1.5 million')).toEqual([7_200_000, 1_500_000]);
  });
  it('ignores spacing and table bars, but not different words', () => {
    expect(quoteIsIn('Dayton  $7.2m', 'x | Dayton | $7.2m |')).toBe(true);
    expect(quoteIsIn('Dayton $7.3m', 'x | Dayton | $7.2m |')).toBe(false);
    expect(quoteIsIn(' ', 'anything')).toBe(false);
  });
  it('rejects unusable values', () => {
    expect(cleanValue('effectiveDate', '2027-02-30')).toBeNull();
    expect(cleanValue('yearBuilt', 'unknown')).toBeNull();
    expect(cleanValue('annualRevenue', '$12m')).toBe('12000000');
  });

  const base: Extraction = {
    facts: [
      { field: 'annualRevenue', value: '12000000', documentId: 'd1', quote: 'Revenue: $12m' },
    ],
    locations: [
      {
        name: 'Dayton',
        facts: [{ field: 'yearBuilt', value: '1998', documentId: 'd1', quote: 'Built 1988' }],
      },
    ],
    lossHistory: 'stated_none',
    lossHistoryDocumentId: 'd1',
    lossHistoryQuote: 'No losses',
    losses: [],
    businessClass: 'printing',
    businessClassReason: '',
  };
  it('marks a value unproven when its own quote says something else', () => {
    const p = assembleFacts(base, [doc('Revenue: $12m. Built 1988. No losses')]);
    expect(p.scalars.annualRevenue?.status).toBe('proven');
    expect(p.locations[0]?.facts.yearBuilt?.status).toBe('unproven');
  });
  it('does not accept "no claims" without a real quote', () => {
    const p = assembleFacts(base, [doc('Revenue: $12m. Built 1988.')]);
    expect(p.lossHistory).toBe('not_provided');
    expect(findGaps(p).map((g) => g.path)).toContain('lossHistory');
  });
  it('keeps a person’s value until the broker sends something newer', () => {
    const fix = {
      path: 'annualRevenue',
      value: '13000000',
      userName: 'Ama',
      createdAt: '2026-12-30T10:00:00.000Z',
    };
    expect(assembleFacts(base, [doc('Revenue: $12m')], [fix]).scalars.annualRevenue).toMatchObject({
      value: '13000000',
      status: 'confirmed',
    });
    const later = doc('Revenue: $12m', 'd1', '2026-12-30T11:00:00.000Z');
    expect(assembleFacts(base, [later], [fix]).scalars.annualRevenue).toMatchObject({
      value: '12000000',
      status: 'proven',
    });
  });
});

describe('appetite checks', () => {
  const facts = (over: Partial<Extraction> = {}) =>
    assembleFacts(
      {
        facts: [],
        locations: [
          {
            name: 'A',
            facts: [
              { field: 'insuredValue', value: '1000000', documentId: 'd1', quote: '1000000' },
              { field: 'yearBuilt', value: '1976', documentId: 'd1', quote: '1976' },
            ],
          },
        ],
        lossHistory: 'claims_listed',
        lossHistoryDocumentId: 'd1',
        lossHistoryQuote: '1976',
        losses: [
          { date: '2021-12-29', kind: 'Fire', amount: '1', documentId: 'd1', quote: '1976' },
        ],
        businessClass: 'retail',
        businessClassReason: '',
        ...over,
      },
      [doc('1000000 1976')],
    );
  const result = (id: string, p = facts()) =>
    runChecks(p, [], DEFAULT_RULES, today).find((c) => c.id === id)?.result;

  it('accepts a building exactly at the age limit and claims outside the window', () => {
    expect(result('buildings')).toBe('pass');
    expect(result('claims')).toBe('pass');
  });
  it('counts claims whose date cannot be read', () => {
    const loss = { date: 'unclear', kind: 'Fire', amount: '1', documentId: 'd1', quote: '1976' };
    expect(result('claims', facts({ losses: [loss, loss] }))).toBe('refer');
  });
  it('says unknown, not pass, when there are no financials', () =>
    expect(result('financials')).toBe('unknown'));
  it('lets the agent be more careful than the rules, never less', () => {
    const refer = runChecks(
      facts(),
      [{ kind: 'conflict', summary: 'x', documentId: 'd1', quote: '', proven: false }],
      DEFAULT_RULES,
      today,
    );
    expect(mustRefer(refer)).toBe(true);
    expect(boundRecommendation('quote', refer)).toBe('refer');
    expect(boundRecommendation('decline', refer)).toBe('decline');
    const declined = runChecks(facts({ businessClass: 'explosives' }), [], DEFAULT_RULES, today);
    expect(boundRecommendation('quote', declined)).toBe('decline');
    expect(boundRecommendation('refer', runChecks(facts(), [], DEFAULT_RULES, today))).toBe(
      'refer',
    );
  });
});

describe('agreeing with the recommendation', () => {
  const quote = { recommendation: 'quote', requiredRole: 'manager' } as const;
  const refer = { recommendation: 'refer', requiredRole: 'manager' } as const;
  it.each([
    ['refer', 'underwriter', quote, true],
    ['refer', 'manager', quote, false],
    ['decline', 'manager', quote, false],
    ['quote', 'manager', refer, true],
    ['decline', 'underwriter', refer, false],
  ] as const)('%s by the %s', (action, role, advice, agrees) =>
    expect(followsAdvice({ action, role }, advice)).toBe(agrees),
  );
});
