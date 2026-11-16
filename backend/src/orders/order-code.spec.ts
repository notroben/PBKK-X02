import { formatOrderCode } from './order-code';

describe('formatOrderCode', () => {
  it.each([
    ['2026', 1, 'FM-2026-0001'],
    ['2026', 142, 'FM-2026-0142'],
    ['2026', 9999, 'FM-2026-9999'],
    ['2027', 10_000, 'FM-2027-10000'],
  ])('year %s number %d is %s', (year, sequence, expected) => {
    expect(formatOrderCode(year, sequence)).toBe(expected);
  });
});
