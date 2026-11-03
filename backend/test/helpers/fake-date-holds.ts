import { DateHolds } from '../../src/availability/date-holds';

/**
 * Stands in for the count of orders that hold each day. Orders do not exist yet (Phase 4), so a
 * test tells it "this day of this city is held twice" and the calendar reacts as it will to real
 * orders. It also remembers what it was asked, so a test can check that the calendar looks only
 * at the days it is about to show.
 */
export class FakeDateHolds extends DateHolds {
  private readonly counts = new Map<string, number>();

  /** Every question asked since the last `reset`. */
  readonly asked: { locationId: string; from: string; until: string }[] = [];

  hold(locationId: string, date: string, count: number): void {
    this.counts.set(`${locationId}|${date}`, count);
  }

  reset(): void {
    this.counts.clear();
    this.asked.length = 0;
  }

  countByDate(
    locationId: string,
    from: string,
    until: string,
  ): Promise<Map<string, number>> {
    this.asked.push({ locationId, from, until });
    const result = new Map<string, number>();
    for (const [key, count] of this.counts) {
      const [id, date] = key.split('|');
      if (id === locationId && date >= from && date <= until && count > 0) {
        result.set(date, count);
      }
    }
    return Promise.resolve(result);
  }
}
