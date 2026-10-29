import { MAX_PRICE, rupiahColumn } from './money';

describe('rupiahColumn', () => {
  it('turns the string PostgreSQL returns for a bigint into a number', () => {
    expect(rupiahColumn.from('1500000')).toBe(1_500_000);
    expect(rupiahColumn.from('0')).toBe(0);
  });

  it('leaves a missing value missing', () => {
    expect(rupiahColumn.from(null)).toBeNull();
    expect(rupiahColumn.from(undefined)).toBeUndefined();
  });

  it('hands a number to the database as it is', () => {
    expect(rupiahColumn.to(1_500_000)).toBe(1_500_000);
  });

  it('refuses a stored value a number cannot hold exactly, instead of rounding it', () => {
    const read = (stored: string): void => {
      rupiahColumn.from(stored);
    };

    expect(() => read('9007199254740993')).toThrow(RangeError);
    expect(() => read('not a number')).toThrow(RangeError);
  });

  it('keeps the largest allowed price far inside the safe range', () => {
    expect(Number.isSafeInteger(MAX_PRICE * 1000)).toBe(true);
  });
});
