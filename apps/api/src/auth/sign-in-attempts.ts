const MAX_TRIES = 10;
const WINDOW_MS = 5 * 60_000;
const MAX_KEPT = 10_000;

/**
 * Slows down password guessing, per address. It is kept in memory, so it covers one server: with
 * several, it belongs in the database.
 */
export class SignInAttempts {
  private readonly failures = new Map<string, { count: number; until: number }>();

  isBlocked(address: string): boolean {
    return this.countFor(address) >= MAX_TRIES;
  }
  failed(address: string) {
    if (this.failures.size > MAX_KEPT) this.failures.clear();
    this.failures.set(address, {
      count: this.countFor(address) + 1,
      until: Date.now() + WINDOW_MS,
    });
  }
  succeeded(address: string) {
    this.failures.delete(address);
  }
  private countFor(address: string) {
    const failure = this.failures.get(address);
    return failure && failure.until > Date.now() ? failure.count : 0;
  }
}
