import { SystemClock } from './clock';

describe('SystemClock', () => {
  it('tells the real time', () => {
    const before = Date.now();

    const now = new SystemClock().now().getTime();

    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });

  it('hands out a new Date each time, so a caller cannot change the clock by changing the date', () => {
    const clock = new SystemClock();

    expect(clock.now()).not.toBe(clock.now());
  });
});
