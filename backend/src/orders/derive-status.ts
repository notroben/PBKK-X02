import { OrderStatus } from './order.entity';

/** The three statuses that follow from money alone. `cancelled` and `expired` follow from decisions. */
export type PaymentStatusOfOrder =
  OrderStatus.AwaitingPayment | OrderStatus.PartiallyPaid | OrderStatus.Paid;

/**
 * Where an order stands once it has received `settledSum` rupiah of verified payments (design
 * §5.3). The status is *worked out from the money*, never set by hand: after every change to a
 * payment the order's status is recomputed here, so the two cannot disagree.
 *
 * - everything paid (or more) is `paid`,
 * - something paid, but not everything, is `partially_paid`,
 * - nothing paid is `awaiting_payment`.
 *
 * The database backs it with CHECK constraints (a `paid` order has `amount_paid = total`, and so on),
 * so a bug elsewhere cannot write an order whose label contradicts its money.
 */
export function deriveStatus(
  total: number,
  settledSum: number,
): PaymentStatusOfOrder {
  if (settledSum >= total) return OrderStatus.Paid;
  if (settledSum > 0) return OrderStatus.PartiallyPaid;
  return OrderStatus.AwaitingPayment;
}
