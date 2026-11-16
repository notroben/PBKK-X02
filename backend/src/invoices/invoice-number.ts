/**
 * An invoice number is the order code with slashes, then the invoice's place in the order's own
 * series: `FM-2026-0142` and 2 give `FM/2026/0142/02`. The first invoice (`/01`) is the opening
 * bill; each accepted payment will issue the next.
 */
export function invoiceNumber(orderCode: string, seq: number): string {
  return `${orderCode.replaceAll('-', '/')}/${String(seq).padStart(2, '0')}`;
}
