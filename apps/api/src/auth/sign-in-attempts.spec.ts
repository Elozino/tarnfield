import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInAttempts } from './sign-in-attempts.js';

describe('SignInAttempts', () => {
  let attempts: SignInAttempts;
  const failTimes = (count: number) => {
    for (let i = 0; i < count; i++) attempts.failed('home');
  };
  beforeEach(() => {
    vi.useFakeTimers();
    attempts = new SignInAttempts();
  });
  afterEach(() => vi.useRealTimers());

  it('blocks an address after ten wrong passwords, and no other', () => {
    failTimes(9);
    expect(attempts.isBlocked('home')).toBe(false);
    failTimes(1);
    expect(attempts.isBlocked('home')).toBe(true);
    expect(attempts.isBlocked('office')).toBe(false);
  });
  it('lets the address try again after five minutes', () => {
    failTimes(10);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(attempts.isBlocked('home')).toBe(false);
  });
  it('starts afresh after the right password', () => {
    failTimes(9);
    attempts.succeeded('home');
    failTimes(1);
    expect(attempts.isBlocked('home')).toBe(false);
  });
});
