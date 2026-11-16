/**
 * Counts how many orders hold each day of a city (design §5.4: an order holds a day once its
 * verified payments reach the deposit). It is the one thing the calendar needs that the
 * availability module does not own, so it sits behind this small class, the way `Clock` does.
 *
 * `OrderDateHolds` is the class bound in `AvailabilityModule`: it counts rows of the orders table.
 * (Until Phase 4 there was no such table, and a class that always answered "none" stood in.) The
 * rules in `date-state.ts` and the endpoint never needed to change, and a test can bind a fake
 * that says "this day is held twice" to try `half` and `full` without arranging real orders.
 */
export abstract class DateHolds {
  /**
   * For `locationId`, from `from` to `until` (both included), how many orders hold each date.
   * A date that is held by no order is missing from the map, and means zero.
   */
  abstract countByDate(
    locationId: string,
    from: string,
    until: string,
  ): Promise<Map<string, number>>;
}
