import {
  type ThrottlerStorage,
  ThrottlerStorageService,
} from '@nestjs/throttler';

/**
 * The real in-memory rate-limit counters, plus a way to wipe them. The login limit is 5 a minute,
 * so a test that logs in a few times would otherwise be refused by the previous test's attempts.
 * Tests call `reset()` between cases and keep the production limits; only a test about rate
 * limiting ever reaches one.
 */
export class ResettableThrottlerStorage implements ThrottlerStorage {
  private inner = new ThrottlerStorageService();

  increment(
    ...args: Parameters<ThrottlerStorage['increment']>
  ): ReturnType<ThrottlerStorage['increment']> {
    return this.inner.increment(...args);
  }

  reset(): void {
    this.inner.onApplicationShutdown(); // stops its clean-up timer
    this.inner = new ThrottlerStorageService();
  }

  onApplicationShutdown(): void {
    this.inner.onApplicationShutdown();
  }
}
