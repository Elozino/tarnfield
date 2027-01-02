import { describe, expect, it } from 'vitest';
import { agreement, day, duration, usd } from './format';
import { locateQuote } from './locate-quote';

describe('locateQuote', () => {
  const text = 'Location | Value\nDayton  |  $7,200,000 (new)\nIt’s – fine';
  const found = (quote: string) => {
    const range = locateQuote(text, quote);
    return range && text.slice(...range);
  };
  it('finds a quote whatever its spacing', () => {
    expect(found('dayton $7,200,000 (new)')).toBe('Dayton  |  $7,200,000 (new)');
  });
  it('finds curly marks and long dashes from plain ones', () => {
    expect(found("it's - fine")).toBe('It’s – fine');
  });
  it('returns null for words that are not there', () => {
    expect(found('Toledo')).toBeNull();
    expect(found('')).toBeNull();
  });
});

describe('formats', () => {
  it('says how often people decided what the agents recommended', () => {
    const says = (agreed: number, decisions: number) =>
      agreement(agreed, decisions)
        ?.replace('Across the team, ', '')
        .replace(' what the AI agents recommended.', '');
    expect(says(0, 0)).toBeUndefined();
    expect(says(1, 1)).toBe('the one decision so far followed');
    expect(says(0, 1)).toBe('the one decision so far went against');
    expect(says(2, 2)).toBe('both decisions so far followed');
    expect(says(0, 2)).toBe('none of the 2 decisions so far followed');
    expect(says(3, 5)).toBe('3 of 5 decisions so far followed');
    expect(says(5, 5)).toBe('all 5 decisions so far followed');
  });
  it('keeps a date on its own day', () => expect(day('2027-03-01')).toBe('March 1, 2027'));
  it('says how long in plain words', () => {
    expect([5, 60, 7200, 200_000].map(duration)).toEqual([
      'under a minute',
      '1 minute',
      '2 hours',
      '2 days',
    ]);
  });
  it('does not show a missing amount as zero', () => expect(usd(null)).toBe('Not known'));
});
