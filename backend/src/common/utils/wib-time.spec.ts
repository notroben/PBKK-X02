import { addDays, datesOfMonth, isRealDate, todayWib } from './wib-time';

describe('todayWib', () => {
  // WIB is UTC+7, so a new day starts in Jakarta at 17:00 UTC the evening before.
  it.each([
    [
      'one millisecond before midnight in Jakarta',
      '2026-11-03T16:59:59.999Z',
      '2026-11-03',
    ],
    ['midnight in Jakarta', '2026-11-03T17:00:00.000Z', '2026-11-04'],
    ['00:01 in Jakarta', '2026-11-03T17:01:00Z', '2026-11-04'],
    ['23:59 in Jakarta', '2026-11-03T16:59:00Z', '2026-11-03'],
    [
      'early morning in Jakarta, still yesterday in UTC',
      '2026-11-03T20:30:00Z',
      '2026-11-04',
    ],
    [
      'seven in the morning in Jakarta, midnight in UTC',
      '2026-11-03T00:00:00Z',
      '2026-11-03',
    ],
    ['the last evening of the year', '2026-12-31T16:59:59Z', '2026-12-31'],
    ['the first moment of the new year', '2026-12-31T17:00:00Z', '2027-01-01'],
    ['the evening before a leap day', '2028-02-28T17:00:00Z', '2028-02-29'],
    [
      'the evening before 1 March in a common year',
      '2027-02-28T17:00:00Z',
      '2027-03-01',
    ],
  ])('%s', (_name, instant, expected) => {
    expect(todayWib(new Date(instant))).toBe(expected);
  });
});

describe('addDays', () => {
  it.each([
    ['2026-11-03', 0, '2026-11-03'],
    ['2026-11-03', 1, '2026-11-04'],
    ['2026-11-03', 3, '2026-11-06'],
    ['2026-11-30', 1, '2026-12-01'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2028-02-28', 2, '2028-03-01'],
    ['2027-02-28', 1, '2027-03-01'],
    ['2026-11-03', 365, '2027-11-03'],
    ['2028-01-01', 366, '2029-01-01'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2028-03-01', -1, '2028-02-29'],
    ['2027-01-01', -1, '2026-12-31'],
    ['2026-11-03', -3, '2026-10-31'],
  ])('%s plus %i days is %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });

  it('is not moved by the days on which clocks change elsewhere in the world', () => {
    // 2026-03-29 and 2026-10-25 are when Europe changes its clocks; a date must not notice.
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
  });
});

describe('datesOfMonth', () => {
  it.each([
    ['2026-11', 30],
    ['2026-12', 31],
    ['2026-02', 28],
    ['2028-02', 29], // divisible by 4
    ['2000-02', 29], // divisible by 400
    ['2100-02', 28], // divisible by 100 but not by 400
  ])('%s has %i days', (month, count) => {
    expect(datesOfMonth(month)).toHaveLength(count);
  });

  it('lists them in order, first and last included', () => {
    const dates = datesOfMonth('2026-11');

    expect(dates[0]).toBe('2026-11-01');
    expect(dates[1]).toBe('2026-11-02');
    expect(dates.at(-1)).toBe('2026-11-30');
    expect([...dates].sort()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
  });

  it('stays inside the month it was asked for', () => {
    for (const month of ['2026-01', '2026-12', '2028-02']) {
      expect(datesOfMonth(month).every((date) => date.startsWith(month))).toBe(
        true,
      );
    }
  });
});

describe('isRealDate', () => {
  it.each([
    '2026-11-04',
    '2028-02-29',
    '2026-12-31',
    '2000-01-01',
    '2099-12-31',
  ])('accepts %s', (text) => {
    expect(isRealDate(text)).toBe(true);
  });

  it.each([
    ['a day that does not exist in that month', '2026-02-30'],
    ['29 February in a common year', '2027-02-29'],
    ['the 31st of a 30-day month', '2026-11-31'],
    ['month 13', '2026-13-01'],
    ['month 0', '2026-00-10'],
    ['day 0', '2026-11-00'],
    ['a year outside 2000 to 2099', '1999-12-31'],
    ['a single-digit month', '2026-1-05'],
    ['a time on the end', '2026-11-04T00:00:00Z'],
    ['spaces around it', ' 2026-11-04'],
    ['another separator', '2026/11/04'],
    ['an empty string', ''],
  ])('refuses %s', (_name, text) => {
    expect(isRealDate(text)).toBe(false);
  });
});
