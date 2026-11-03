import { addDays } from '../common/utils/wib-time';

/** The first and the last event date a customer may choose. Both are included. */
export interface BookingWindow {
  from: string;
  until: string;
}

/**
 * Which event dates can be booked, counted from today in Jakarta (design §3.5): not sooner than
 * `minLeadDays` from now, because the team needs time to prepare, and not later than
 * `maxHorizonDays`, because a booking years ahead is a typing mistake rather than a plan.
 * The calendar uses it to leave out dates that cannot be chosen, and from Phase 4 the order
 * itself uses the same function to refuse them, so the two always agree.
 */
export function bookingWindow(
  today: string,
  minLeadDays: number,
  maxHorizonDays: number,
): BookingWindow {
  return {
    from: addDays(today, minLeadDays),
    until: addDays(today, maxHorizonDays),
  };
}

/** Dates written as `2026-11-04` sort the same way as the days they stand for, so text can be compared. */
export function isInWindow(date: string, window: BookingWindow): boolean {
  return date >= window.from && date <= window.until;
}
