import type { ValueTransformer } from 'typeorm';

/**
 * Money is whole rupiah: an integer, never a float, never cents (TECHNICAL_DESIGN.md §5.1).
 * A price above this is refused when it is entered, long before it could be a problem for the
 * totals that add prices together.
 */
export const MAX_PRICE = 1_000_000_000;

/**
 * Maps a PostgreSQL `bigint` column to a JavaScript number. The driver hands bigints over as
 * strings, because in general they can be larger than a number holds exactly. Rupiah amounts are
 * far below 9×10¹⁵, so a number is exact; if a value ever were not, it is refused here rather than
 * silently rounded.
 */
export const rupiahColumn: ValueTransformer = {
  to: (amount: number | null | undefined) => amount,
  from: (stored: string | null | undefined) => {
    if (stored === null || stored === undefined) return stored;
    const amount = Number(stored);
    if (!Number.isSafeInteger(amount)) {
      throw new RangeError(`The stored amount ${stored} is not a safe integer`);
    }
    return amount;
  },
};
