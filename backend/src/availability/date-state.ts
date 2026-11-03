/**
 * What a visitor is told about a day. It is a label and never a number: how many events the
 * business has on a given day is its own business (design §5.5).
 */
export const DATE_STATES = ['available', 'half', 'full'] as const;
export type DateState = (typeof DATE_STATES)[number];

/** Everything the label is worked out from. */
export interface DayFacts {
  /** How many orders hold this day: those whose verified payments have reached the deposit (§5.4). */
  held: number;
  /** How many events the city can run that day, after any override. */
  capacity: number;
  /** Staff closed the day. */
  blocked: boolean;
}

/**
 * The one rule behind every calendar. A closed day and a day with no room left look the same to
 * a visitor, because either way the answer is "choose another date". `half` exists only where
 * the capacity is above one: with a capacity of one, a single order already fills the day.
 */
export function dateState({ held, capacity, blocked }: DayFacts): DateState {
  if (blocked || held >= capacity) return 'full';
  return held > 0 ? 'half' : 'available';
}

/**
 * How many events a city can run on one day. A day may carry its own number (a big venue is
 * booked, so two crews are free); without one, the city's usual number applies. A day with no
 * stored row at all is the same as a day with no override.
 */
export function effectiveCapacity(
  cityCapacity: number,
  override: number | null | undefined,
): number {
  return override ?? cityCapacity;
}
