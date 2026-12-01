import { type Order, OrderStatus } from './order.entity';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Whether an order has lapsed (design §5.3): still waiting for its first money, holding no day, and
 * past its deadline. A proof waiting for staff also keeps an order open; that is a question about
 * payments, so whoever asks this one asks that one too.
 */
export function isOverdue(
  order: Pick<Order, 'status' | 'holdsDate' | 'amountPaid' | 'expiresAt'>,
  now: Date,
): boolean {
  return (
    order.status === OrderStatus.AwaitingPayment &&
    !order.holdsDate &&
    order.amountPaid === 0 &&
    order.expiresAt.getTime() < now.getTime()
  );
}

/**
 * The deadline of an order that a staff decision has left waiting for money again (a proof was
 * rejected, a payment was voided): at least a full validity period from now, and never earlier
 * than it already was. Without this, an order past its first deadline would lapse a minute after
 * the customer was invited to send another proof.
 */
export function extendedDeadline(
  current: Date,
  now: Date,
  validHours: number,
): Date {
  const fresh = new Date(now.getTime() + validHours * HOUR_MS);
  return fresh.getTime() > current.getTime() ? fresh : current;
}
