import { Injectable } from '@nestjs/common';

/**
 * Counts how many orders hold each day of a city (design §5.4: an order holds a day once its
 * verified payments reach the deposit). It is the one thing the calendar needs that the
 * availability module does not own, so it sits behind this small class, the way `Clock` does.
 *
 * Orders arrive in Phase 4, and until then nothing can hold a day. The class bound in
 * `AvailabilityModule` is therefore `NoDateHolds`, which always answers "none". Phase 4 binds a
 * class that counts rows of the orders table instead. The rules in `date-state.ts` and the
 * endpoint do not change when it does, and a test can bind a fake that says "this day is held
 * twice", which is how `half` and `full` are tested before there is an order to hold anything.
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

/** Phase 3: there are no orders yet, so no day is held. */
@Injectable()
export class NoDateHolds extends DateHolds {
  countByDate(): Promise<Map<string, number>> {
    return Promise.resolve(new Map<string, number>());
  }
}
