import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types';
import { DateClaims } from '../availability/date-claims';
import { Clock } from '../common/clock/clock';
import type { EnvironmentVariables } from '../config/env.validation';
import type { PaymentInvoiceSnapshot } from '../invoices/invoice-snapshot';
import { InvoicesService } from '../invoices/invoices.service';
import { Location } from '../locations/location.entity';
import { OutboxService } from '../mail/outbox.service';
import { deriveStatus } from '../orders/derive-status';
import { extendedDeadline } from '../orders/order-deadline';
import { OrderItem } from '../orders/order-item.entity';
import { Order, OrderStatus } from '../orders/order.entity';
import { User } from '../users/user.entity';
import { Payment, PaymentStatus } from './payment.entity';
import {
  amountExceedsBalance,
  orderNotPayable,
  paymentNotLatest,
  paymentNotSettled,
} from './payments.errors';

/** The orders that can still receive money. */
const PAYABLE: OrderStatus[] = [
  OrderStatus.AwaitingPayment,
  OrderStatus.PartiallyPaid,
];

/**
 * The one place where money is counted on an order, and the one place where its date is locked or
 * released (design §5.4). `settle` turns a payment into money: approving a customer's proof and
 * recording a payment directly both end there, so there is exactly one set of rules. `reverse`
 * takes a payment back when it was recorded in error.
 *
 * **The caller owns the transaction and has already locked the order row** (`SELECT … FOR UPDATE`).
 * That lock is what serialises everything that can happen to one order (a second approval, a
 * cancel, another proof), and everything below relies on it. If any step throws, the caller's
 * transaction rolls back and the payment is left exactly as it was: still pending, no money moved.
 *
 * The locks are always taken in the same order, **order row first, then the day's row**, so two
 * settlements can never wait for each other's locks and deadlock.
 */
@Injectable()
export class PaymentSettlement {
  private readonly appUrl: string;
  private readonly orderValidHours: number;

  constructor(
    private readonly dateClaims: DateClaims,
    private readonly invoices: InvoicesService,
    private readonly outbox: OutboxService,
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
    this.orderValidHours = config.get('ORDER_VALID_HOURS', { infer: true });
  }

  /**
   * Counts `payment` towards `order`. The payment may be an existing `pending` one (approving a
   * proof) or a new, unsaved one (staff recording money they received); it is saved here.
   *
   * @throws ORDER_NOT_PAYABLE (409) when the order is cancelled, expired or already paid.
   * @throws AMOUNT_EXCEEDS_BALANCE (422) when the payment is more than what is still owed.
   * @throws DATE_CLOSED / DATE_TAKEN (409) when this payment would lock the date and it cannot be.
   */
  async settle(
    manager: EntityManager,
    order: Order,
    payment: Payment,
    reviewer: Pick<AuthenticatedUser, 'id'>,
  ): Promise<void> {
    // What is allowed. (A payment that is not pending is refused by the caller, which knows
    // whether it is approving an existing proof or recording a new payment.)
    if (!PAYABLE.includes(order.status)) throw orderNotPayable();
    const balance = order.total - order.amountPaid;
    if (payment.amount > balance) throw amountExceedsBalance(balance);

    const newPaid = order.amountPaid + payment.amount;

    // This payment would lock the date: take a place on the day, or fail. A day is claimed once
    // per order, by whichever payment first reaches the deposit.
    if (!order.holdsDate && newPaid >= order.dpRequired) {
      await this.dateClaims.claim(manager, order.locationId, order.eventDate);
      order.holdsDate = true;
    }

    // Record the decision and the money together.
    payment.status = PaymentStatus.Settled;
    payment.reviewedBy = reviewer.id;
    payment.reviewedAt = this.clock.now();
    order.amountPaid = newPaid;
    order.status = deriveStatus(order.total, newPaid);
    await manager.save(payment);
    await manager.save(order);

    await this.issueInvoiceAndEmail(manager, order, payment);
  }

  /**
   * Takes back a payment that was recorded in error (design §5.3, "payment voided"). As with
   * `settle`, **the caller owns the transaction and has locked the order row**.
   *
   * The payment stays as a record, marked voided with who, when and why; its invoice is marked void;
   * what the order has paid is added up again; the status follows; and if less than the deposit is
   * left, the order gives its day back. Nothing is refunded here: this corrects the books.
   *
   * Payments are voided **newest first**. Every payment's invoice states the running total of all
   * money received up to it, so voiding an older payment would leave a newer invoice claiming money
   * that no longer counts (even a LUNAS mark). Newest first keeps every valid invoice true.
   *
   * No lock on the day is needed, because this only ever *releases* a place: a claim counting at the
   * same moment still sees it as taken until this commits, which can refuse someone a moment too
   * early but can never oversell.
   *
   * @throws PAYMENT_NOT_SETTLED (409) when the payment is pending, rejected or already voided.
   * @throws PAYMENT_NOT_LATEST (409) when a newer payment of the order still counts.
   */
  async reverse(
    manager: EntityManager,
    order: Order,
    payment: Payment,
    admin: Pick<AuthenticatedUser, 'id'>,
    reason: string,
  ): Promise<void> {
    if (payment.status !== PaymentStatus.Settled) throw paymentNotSettled();
    if (await this.invoices.hasNewerValidInvoice(manager, payment.id)) {
      throw paymentNotLatest();
    }

    const now = this.clock.now();
    payment.status = PaymentStatus.Voided;
    payment.voidedBy = admin.id;
    payment.voidedAt = now;
    payment.voidReason = reason;
    await manager.save(payment);
    await this.invoices.voidForPayment(manager, payment.id, reason);

    // Added up again from the payments that still count, not subtracted from the stored total.
    const counted = await manager.findBy(Payment, {
      orderId: order.id,
      status: PaymentStatus.Settled,
    });
    order.amountPaid = counted.reduce((sum, other) => sum + other.amount, 0);
    if (order.amountPaid < order.dpRequired) order.holdsDate = false;
    // `cancelled` and `expired` are decisions; taking money back does not undo them.
    if (PAYABLE.includes(order.status) || order.status === OrderStatus.Paid) {
      order.status = deriveStatus(order.total, order.amountPaid);
    }
    // Unpaid again: give the customer time, or the expiry sweep would take the order at once.
    if (order.status === OrderStatus.AwaitingPayment) {
      order.expiresAt = extendedDeadline(
        order.expiresAt,
        now,
        this.orderValidHours,
      );
    }
    await manager.save(order);
  }

  /** The invoice of this payment (`/02`, `/03` …) and the "payment approved" email, in the same transaction. */
  private async issueInvoiceAndEmail(
    manager: EntityManager,
    order: Order,
    payment: Payment,
  ): Promise<void> {
    // One after another: a transaction has one connection, which runs one query at a time.
    const city = await manager.findOneByOrFail(Location, {
      id: order.locationId,
    });
    const customer = await manager.findOneByOrFail(User, { id: order.userId });
    const items = await manager.find(OrderItem, {
      where: { orderId: order.id },
      order: { position: 'ASC' },
    });
    const settledPayments = await manager.find(Payment, {
      where: { orderId: order.id, status: PaymentStatus.Settled },
      order: { reviewedAt: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });

    const invoice = await this.invoices.issueForPayment(manager, {
      order,
      payment,
      cityName: city.name,
      items,
      settledPayments,
    });

    await this.outbox.enqueue(manager, {
      to: customer.email,
      template: 'payment-approved',
      dedupeKey: `payment-approved:${payment.id}`,
      payload: {
        orderUrl: `${this.appUrl}/pesanan/${order.id}`,
        dateLocked: order.holdsDate,
        invoice: invoice.snapshot as PaymentInvoiceSnapshot,
      },
    });
  }
}
