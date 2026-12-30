import { describe, expect, it } from 'vitest';
import {
  followsAdvice,
  assembleFacts,
  boundRecommendation,
  buildingTypeOf,
  cleanValue,
  DEFAULT_RULES,
  type Extraction,
  findGaps,
  isException,
  mustRefer,
  numbersIn,
  quoteIsIn,
  roleForQuote,
  RulesSchema,
  runChecks,
  stateOf,
} from './index.js';

const today = new Date('2026-12-30T00:00:00Z');
const doc = (content: string, id = 'd1', createdAt = '2026-12-30T09:00:00.000Z') => ({
  id,
  content,
  createdAt,
});

describe('approval ladder', () => {
  const quoteFor = (insuredValue: number, isException = false) =>
    roleForQuote({ insuredValue, isException }, DEFAULT_RULES);

  it.each([
    [1, 'underwriter'],
    [10_000_000, 'underwriter'],
    [10_000_001, 'senior'],
    [50_000_000, 'senior'],
    [50_000_001, 'cuo'],
  ])('$%d of insured value needs the %s', (value, role) => expect(quoteFor(value)).toBe(role));

  it('takes an exception to a senior underwriter, whatever its size', () => {
    expect(quoteFor(1, true)).toBe('senior');
  });
  it('never lowers a level because of an exception', () => {
    expect(quoteFor(60_000_000, true)).toBe('cuo');
  });
  it('refuses limits that are out of order, and a guide with a type missing', () => {
    const isValid = (rules: object) =>
      RulesSchema.safeParse({ ...DEFAULT_RULES, ...rules }).success;
    expect(isValid({})).toBe(true);
    expect(isValid({ insuredValueLimits: { underwriter: 2, senior: 1 } })).toBe(false);
    expect(isValid({ buildingTypes: DEFAULT_RULES.buildingTypes.slice(1) })).toBe(false);
  });
});

describe('reading an address and a construction type', () => {
  it.each([
    ['410 Harbor Rd, Des Moines, IA', 'IA'],
    ['77 Depot St, Omaha, NE 68102', 'NE'],
    ['1 Coal St, Charleston, West Virginia 25301', 'WV'],
    ['9 Mill Ln, Akron, Ohio', 'OH'],
    ['100 Washington Ave', null],
    ['Unit 4, Somewhere, ZZ', null],
  ])('%s is in %s', (address, state) => expect(stateOf(address)).toBe(state));

  it.each([
    ['Steel frame', 'steel'],
    ['Insulated steel panel', 'steel'],
    ['Reinforced concrete', 'concrete'],
    ['Wood joisted masonry', 'wood'],
    ['Brick and block', 'masonry'],
    ['Frame', 'wood'],
    ['To be confirmed', null],
  ])('%s is %s', (words, type) => expect(buildingTypeOf(words)).toBe(type));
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
  const facts = (
    over: Partial<Extraction> = {},
    { address = '1 High St, Akron, OH', construction = 'Masonry' } = {},
  ) =>
    assembleFacts(
      {
        facts: [],
        locations: [
          {
            name: 'A',
            facts: [
              { field: 'insuredValue', value: '1000000', documentId: 'd1', quote: '1000000' },
              { field: 'yearBuilt', value: '1976', documentId: 'd1', quote: '1976' },
              { field: 'address', value: address, documentId: 'd1', quote: '1976' },
              { field: 'construction', value: construction, documentId: 'd1', quote: '1976' },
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
  it('refers a state or a building type outside the guide', () => {
    expect(result('states')).toBe('pass');
    expect(result('states', facts({}, { address: '5 Bay St, Tampa, FL' }))).toBe('refer');
    expect(result('states', facts({}, { address: '5 Bay St' }))).toBe('unknown');
    expect(result('buildingTypes')).toBe('pass');
    expect(result('buildingTypes', facts({}, { construction: 'Wood frame' }))).toBe('refer');
    expect(result('buildingTypes', facts({}, { construction: 'Mixed' }))).toBe('unknown');
  });
  it('treats a business we decline as an exception, so an underwriter cannot quote it', () => {
    const declined = facts({ businessClass: 'explosives' });
    expect(isException(runChecks(declined, [], DEFAULT_RULES, today))).toBe(true);
    expect(isException(runChecks(facts(), [], DEFAULT_RULES, today))).toBe(false);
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
  const quote = { recommendation: 'quote', requiredRole: 'senior' } as const;
  const refer = { recommendation: 'refer', requiredRole: 'senior' } as const;
  it.each([
    ['refer', 'underwriter', quote, true],
    ['refer', 'senior', quote, false],
    ['decline', 'senior', quote, false],
    ['quote', 'senior', refer, true],
    ['decline', 'underwriter', refer, false],
  ] as const)('%s by the %s', (action, role, advice, agrees) =>
    expect(followsAdvice({ action, role }, advice)).toBe(agrees),
  );
});
