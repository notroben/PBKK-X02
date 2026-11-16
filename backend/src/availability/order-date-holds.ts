import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order } from '../orders/order.entity';
import { DateHolds } from './date-holds';

/**
 * Counts the orders that hold each day, straight from the orders table. An order holds its day
 * (`holds_date`) only once its verified payments reach the deposit, so an order that is merely
 * placed counts for nothing: two people may order the same last place, and the first to pay gets it.
 *
 * The query runs through the partial index `orders_slot_idx`, which holds exactly these orders.
 */
@Injectable()
export class OrderDateHolds extends DateHolds {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
  ) {
    super();
  }

  async countByDate(
    locationId: string,
    from: string,
    until: string,
  ): Promise<Map<string, number>> {
    const rows = await this.orders
      .createQueryBuilder('o')
      // Asked for as text. A raw `date` would come back as a JavaScript Date in the server's own
      // time zone, which is exactly what business dates must never be (see wib-time.ts).
      .select(`to_char(o.event_date, 'YYYY-MM-DD')`, 'date')
      .addSelect('COUNT(*)', 'held')
      .where('o.location_id = :locationId', { locationId })
      .andWhere('o.holds_date = true')
      .andWhere('o.event_date BETWEEN :from AND :until', { from, until })
      .groupBy('o.event_date')
      .getRawMany<{ date: string; held: string }>();

    // PostgreSQL hands COUNT(*) over as text.
    return new Map(rows.map((row) => [row.date, Number(row.held)]));
  }
}
