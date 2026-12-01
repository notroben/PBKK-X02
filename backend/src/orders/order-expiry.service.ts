import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Clock } from '../common/clock/clock';
import type { EnvironmentVariables } from '../config/env.validation';
import { Location } from '../locations/location.entity';
import { OutboxService } from '../mail/outbox.service';
import { Payment, PaymentStatus } from '../payments/payment.entity';
import { User } from '../users/user.entity';
import { isOverdue } from './order-deadline';
import { Order, OrderStatus } from './order.entity';

/** How many overdue orders one run handles. What is left is taken by the next run. */
export const EXPIRY_BATCH_SIZE = 100;

/**
 * The expiry sweep (design §5.3, U-23): an order that nobody paid for lapses at its deadline, and
 * the customer is told by email. **An order never lapses while it holds a day, or while a proof is
 * waiting for staff:** a customer who has paid and is waiting must not lose the order.
 *
 * It is called on a timer (`TasksService`) and knows nothing about timers, so a test calls it with
 * a clock it controls.
 */
@Injectable()
export class OrderExpiryService {
  private readonly logger = new Logger(OrderExpiryService.name);
  private readonly appUrl: string;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly outbox: OutboxService,
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  /**
   * Expires every overdue order (up to one batch) and returns how many. Each order has its own
   * transaction, so one that fails does not hold back or undo the others.
   */
  async expireDue(): Promise<number> {
    // A first, unlocked look: only to know which orders are worth locking. Orders with a waiting
    // proof are left out here, or a hundred of them could fill every batch.
    const candidates = await this.dataSource
      .getRepository(Order)
      .createQueryBuilder('o')
      .select('o.id')
      .where('o.status = :awaiting AND o.holdsDate = false', {
        awaiting: OrderStatus.AwaitingPayment,
      })
      .andWhere('o.amountPaid = 0')
      .andWhere('o.expiresAt < :now', { now: this.clock.now() })
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status = :pending)`,
        { pending: PaymentStatus.Pending },
      )
      .orderBy('o.expiresAt', 'ASC')
      .addOrderBy('o.id', 'ASC')
      .limit(EXPIRY_BATCH_SIZE)
      .getMany();

    let expired = 0;
    for (const { id } of candidates) {
      try {
        if (await this.expireOne(id)) expired += 1;
      } catch (error) {
        this.logger.error(
          `Order ${id} could not be expired; the next run tries again`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return expired;
  }

  /**
   * Expires one order if it still deserves it, **judged after its row is locked**: between being
   * listed and being locked, a proof may have arrived or a payment been recorded. The change and
   * the email commit together.
   *
   * `skip_locked`: an order that someone is changing right now (an upload, an approval, another
   * instance of this sweep) is left alone instead of waited for; the next run looks again.
   */
  expireOne(orderId: string): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id: orderId },
        lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
      });
      if (!order || !isOverdue(order, this.clock.now())) return false;
      const proofWaiting = await manager.existsBy(Payment, {
        orderId,
        status: PaymentStatus.Pending,
      });
      if (proofWaiting) return false;

      order.status = OrderStatus.Expired;
      await manager.save(order);

      const customer = await manager.findOneByOrFail(User, {
        id: order.userId,
      });
      const city = await manager.findOneByOrFail(Location, {
        id: order.locationId,
      });
      await this.outbox.enqueue(manager, {
        to: customer.email,
        template: 'order-expired',
        dedupeKey: `order-expired:${order.id}`,
        payload: {
          orderUrl: `${this.appUrl}/pesanan/${order.id}`,
          bookingUrl: `${this.appUrl}/pesan`,
          orderCode: order.code,
          customerName: order.customerName,
          eventDate: order.eventDate,
          city: city.name,
          expiredAt: order.expiresAt.toISOString(),
        },
      });
      return true;
    });
  }
}
