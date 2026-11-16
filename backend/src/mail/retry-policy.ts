const MINUTE = 60_000;

/**
 * How long to wait after each failed attempt before the next (design §8.1): the first failure
 * waits a minute, the second five, the third thirty, the fourth two hours. A mail server that is
 * down for a few minutes costs one retry; one that is down for hours is not hammered.
 */
const DELAYS_MS = [1 * MINUTE, 5 * MINUTE, 30 * MINUTE, 120 * MINUTE];

/** After this many failed attempts the message is given up on and marked `failed`, where an admin can see it. */
export const MAX_ATTEMPTS = DELAYS_MS.length + 1;

/**
 * How long to wait before trying again, given how many attempts have failed so far (at least 1).
 * `null` means the message has used all its attempts: stop.
 */
export function retryDelayMs(failedAttempts: number): number | null {
  if (failedAttempts >= MAX_ATTEMPTS) return null;
  return DELAYS_MS[failedAttempts - 1] ?? null;
}
