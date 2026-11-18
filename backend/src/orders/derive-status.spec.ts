import { deriveStatus } from './derive-status';
import { OrderStatus } from './order.entity';

describe('deriveStatus', () => {
  it.each([
    // total, settled, expected
    [1_400_000, 0, OrderStatus.AwaitingPayment],
    [1_400_000, 1, OrderStatus.PartiallyPaid],
    [1_400_000, 500_000, OrderStatus.PartiallyPaid],
    [1_400_000, 1_399_999, OrderStatus.PartiallyPaid],
    [1_400_000, 1_400_000, OrderStatus.Paid],
    // The database refuses more than the total, but the function is still total: more is paid.
    [1_400_000, 1_400_001, OrderStatus.Paid],
    [1, 0, OrderStatus.AwaitingPayment],
    [1, 1, OrderStatus.Paid],
  ])('an order of %i with %i settled is %s', (total, settled, expected) => {
    expect(deriveStatus(total, settled)).toBe(expected);
  });

  it('never answers cancelled or expired: those are decisions, not arithmetic', () => {
    const answers: OrderStatus[] = [0, 1, 500_000, 1_000_000].map((paid) =>
      deriveStatus(1_000_000, paid),
    );

    expect(answers).not.toContain(OrderStatus.Cancelled);
    expect(answers).not.toContain(OrderStatus.Expired);
  });
});
