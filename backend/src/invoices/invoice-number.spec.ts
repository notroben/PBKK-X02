import { invoiceNumber } from './invoice-number';

describe('invoiceNumber', () => {
  it.each([
    ['FM-2026-0142', 1, 'FM/2026/0142/01'],
    ['FM-2026-0142', 2, 'FM/2026/0142/02'],
    ['FM-2026-0001', 10, 'FM/2026/0001/10'],
    ['FM-2027-10000', 3, 'FM/2027/10000/03'],
  ])('%s, invoice %d: %s', (code, seq, expected) => {
    expect(invoiceNumber(code, seq)).toBe(expected);
  });
});
