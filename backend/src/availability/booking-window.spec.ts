import { bookingWindow, isInWindow } from './booking-window';

describe('bookingWindow', () => {
  it('starts after the lead time and ends at the horizon, both counted from today', () => {
    expect(bookingWindow('2026-11-03', 1, 365)).toEqual({
      from: '2026-11-04',
      until: '2027-11-03',
    });
  });

  it('lets a lead time of zero book today', () => {
    expect(bookingWindow('2026-11-03', 0, 30).from).toBe('2026-11-03');
  });

  it('crosses month and year ends', () => {
    expect(bookingWindow('2026-12-31', 1, 31)).toEqual({
      from: '2027-01-01',
      until: '2027-01-31',
    });
  });
});

describe('isInWindow', () => {
  const window = { from: '2026-11-04', until: '2027-11-03' };

  it.each([
    ['the day before the window', '2026-11-03', false],
    ['the first day', '2026-11-04', true],
    ['the second day', '2026-11-05', true],
    ['the middle', '2027-05-01', true],
    ['the last day', '2027-11-03', true],
    ['the day after the window', '2027-11-04', false],
    ['a day long ago', '2019-01-01', false],
    ['a day far ahead', '2099-01-01', false],
  ])('%s', (_name, date, expected) => {
    expect(isInWindow(date, window)).toBe(expected);
  });

  it('compares across a year end correctly', () => {
    // As text, "2027-01-01" is greater than "2026-12-31"; as numbers it would not be.
    expect(
      isInWindow('2027-01-01', { from: '2026-12-31', until: '2027-01-02' }),
    ).toBe(true);
    expect(
      isInWindow('2026-12-30', { from: '2026-12-31', until: '2027-01-02' }),
    ).toBe(false);
  });
});
