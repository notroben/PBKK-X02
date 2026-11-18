import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Location } from '../locations/location.entity';
import { Order } from '../orders/order.entity';
import { AvailabilitySlot } from './availability-slot.entity';
import { dateClosed, dateTaken } from './availability.errors';
import { effectiveCapacity } from './date-state';

/**
 * Taking one of a day's places. This is the heart of the project: two customers may order the
 * last place on a day, and the one whose payment is verified first gets it. Their two payments
 * are verified by two requests that can arrive in the same millisecond, and exactly one of them
 * must win.
 *
 * It must run **inside the transaction that marks the order as holding the day**, because the lock
 * it takes lasts until that transaction ends. In order:
 *
 * 1. Make sure a row exists for this city and day (`INSERT … ON CONFLICT DO NOTHING`). Most days
 *    have none, and you cannot lock a row that does not exist. The unique pair
 *    `(location_id, date)` is what makes this safe when two requests do it at once.
 * 2. Lock that row (`SELECT … FOR UPDATE`). Whoever holds it is the only one counting this day;
 *    anyone else waits here until the first transaction commits or rolls back.
 * 3. Only now count the orders that hold the day, and compare with the capacity. Counting
 *    *before* the lock would let two requests both see "one place left".
 *
 * Nothing is stored as a running total, so there is no number that could drift away from the
 * orders themselves. The transaction must stay at PostgreSQL's default `READ COMMITTED` (design
 * D13): under `REPEATABLE READ` the second request would count with a snapshot taken before the
 * first committed, and both would win without an error.
 */
@Injectable()
export class DateClaims {
  /**
   * Checks that the day still has room and is not closed, holding its lock until the caller's
   * transaction ends. It does not mark the order: the caller does that next, in the same transaction.
   *
   * @throws DATE_CLOSED (409) when staff closed the day, DATE_TAKEN (409) when it is full.
   */
  async claim(
    manager: EntityManager,
    locationId: string,
    date: string,
  ): Promise<void> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(AvailabilitySlot)
      .values({ locationId, date })
      .orIgnore()
      .execute();

    const slot = await manager.findOneOrFail(AvailabilitySlot, {
      where: { locationId, date },
      lock: { mode: 'pessimistic_write' },
    });
    if (slot.isBlocked) throw dateClosed();

    const location = await manager.findOneByOrFail(Location, {
      id: locationId,
    });
    const capacity = effectiveCapacity(
      location.dailyCapacity,
      slot.capacityOverride,
    );
    const held = await manager.countBy(Order, {
      locationId,
      eventDate: date,
      holdsDate: true,
    });
    if (held >= capacity) throw dateTaken();
  }
}
