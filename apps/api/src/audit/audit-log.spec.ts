import { describe, expect, it } from 'vitest';
import { canonical } from './audit-log.js';

describe('canonical', () => {
  it('gives the same text whatever order the keys came in', () => {
    expect(canonical({ b: 1, a: [{ d: 2, c: null }] })).toBe(
      canonical({ a: [{ c: null, d: 2 }], b: 1 }),
    );
  });
  it('leaves out undefined, as JSON does', () => {
    expect(canonical({ a: undefined, b: 1 })).toBe('{"b":1}');
  });
});
