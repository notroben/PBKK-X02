import { Clock } from '../../src/common/clock/clock';
import { durationToSeconds } from '../../src/common/utils/duration';

/**
 * Time as the application sees it in a test: frozen where it starts, and moved only when the test
 * says so. This is how "a refresh token that is 7 days old" is tested without waiting 7 days.
 * (Libraries that read the real clock themselves, such as the JWT library checking `exp`, are
 * not affected; tests craft expired tokens directly.)
 */
export class FakeClock extends Clock {
  constructor(private current = new Date()) {
    super();
  }

  now(): Date {
    return new Date(this.current);
  }

  set(date: Date | string): void {
    this.current = new Date(date);
  }

  /** Moves forward by a duration written like the settings: '15m', '7d'. */
  advance(duration: string): void {
    this.advanceMs(durationToSeconds(duration) * 1000);
  }

  advanceMs(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}
