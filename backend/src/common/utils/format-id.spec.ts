import { formatDate, formatMoment, formatRupiah } from './format-id';

/** The space after "Rp" is a non-breaking space in some Node builds; `\s` matches it, so compare with it made ordinary. */
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('formatRupiah', () => {
  it.each([
    [0, 'Rp 0'],
    [500, 'Rp 500'],
    [1_400_000, 'Rp 1.400.000'],
    [1_000_000_000, 'Rp 1.000.000.000'],
  ])('%d is %s', (amount, expected) => {
    expect(plain(formatRupiah(amount))).toBe(expected);
  });
});

describe('formatDate', () => {
  it.each([
    ['2026-12-12', 'Sabtu, 12 Desember 2026'],
    ['2026-11-04', 'Rabu, 4 November 2026'],
    ['2027-01-01', 'Jumat, 1 Januari 2027'],
    ['2028-02-29', 'Selasa, 29 Februari 2028'],
  ])('%s is %s', (date, expected) => {
    expect(formatDate(date)).toBe(expected);
  });
});

describe('formatMoment', () => {
  it('shows Jakarta time, seven hours ahead of UTC', () => {
    expect(formatMoment(new Date('2026-11-17T03:30:00Z'))).toBe(
      '17 November 2026 pukul 10.30 WIB',
    );
  });

  it('moves to the next day in Jakarta when it is evening in UTC', () => {
    expect(formatMoment(new Date('2026-11-17T20:00:00Z'))).toBe(
      '18 November 2026 pukul 03.00 WIB',
    );
  });
});
