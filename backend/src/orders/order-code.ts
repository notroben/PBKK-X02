/**
 * The order code people read out and write down: `FM-2026-0142`, the year it was placed and a
 * running number. The number comes from a PostgreSQL sequence, which never hands out the same
 * value twice (not even to two requests at once), and which is not rolled back when an order
 * fails to save: gaps are normal and harmless (design §5.1). A number above 9999 simply gets a
 * fifth digit.
 */
export function formatOrderCode(year: string, sequence: number): string {
  return `FM-${year}-${String(sequence).padStart(4, '0')}`;
}
