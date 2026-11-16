import { MAX_ATTEMPTS, retryDelayMs } from './retry-policy';

const MINUTE = 60_000;

describe('retryDelayMs', () => {
  it.each([
    [1, 1 * MINUTE],
    [2, 5 * MINUTE],
    [3, 30 * MINUTE],
    [4, 120 * MINUTE],
  ])('after %d failed attempt(s) wait %d ms', (failed, expected) => {
    expect(retryDelayMs(failed)).toBe(expected);
  });

  it('gives up after the fifth failure, which is the last attempt allowed', () => {
    expect(MAX_ATTEMPTS).toBe(5);
    expect(retryDelayMs(5)).toBeNull();
    expect(retryDelayMs(6)).toBeNull();
  });

  it('waits longer each time', () => {
    const delays = [1, 2, 3, 4].map((failed) => retryDelayMs(failed) as number);

    expect([...delays].sort((a, b) => a - b)).toEqual(delays);
  });
});
