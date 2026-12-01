import { extendedDeadline, isOverdue } from './order-deadline';
import { OrderStatus } from './order.entity';

const NOW = new Date('2026-11-05T05:00:00.000Z');
const at = (msFromNow: number) => new Date(NOW.getTime() + msFromNow);
const HOUR = 60 * 60 * 1000;

/** An order that nobody paid, one millisecond past its deadline. */
const lapsed = {
  status: OrderStatus.AwaitingPayment,
  holdsDate: false,
  amountPaid: 0,
  expiresAt: at(-1),
};

describe('isOverdue', () => {
  it('is true for an unpaid order past its deadline', () => {
    expect(isOverdue(lapsed, NOW)).toBe(true);
  });

  it.each([
    ['exactly at the deadline', 0],
    ['a millisecond before it', 1],
    ['a day before it', 24 * HOUR],
  ])('is false %s', (_when, offset) => {
    expect(isOverdue({ ...lapsed, expiresAt: at(offset) }, NOW)).toBe(false);
  });

  it.each([
    OrderStatus.PartiallyPaid,
    OrderStatus.Paid,
    OrderStatus.Cancelled,
    OrderStatus.Expired,
  ])('is false for an order that is %s', (status) => {
    expect(isOverdue({ ...lapsed, status }, NOW)).toBe(false);
  });

  it('is false for an order that holds a date, whatever its label says', () => {
    expect(isOverdue({ ...lapsed, holdsDate: true }, NOW)).toBe(false);
  });

  it('is false for an order with money on it, whatever its label says', () => {
    expect(isOverdue({ ...lapsed, amountPaid: 1 }, NOW)).toBe(false);
  });
});

describe('extendedDeadline', () => {
  it('gives a full validity period from now to an order past its deadline', () => {
    expect(extendedDeadline(at(-5 * HOUR), NOW, 48)).toEqual(at(48 * HOUR));
  });

  it('gives a full period from now when less than that was left', () => {
    expect(extendedDeadline(at(1 * HOUR), NOW, 48)).toEqual(at(48 * HOUR));
  });

  it('never makes a deadline earlier', () => {
    expect(extendedDeadline(at(72 * HOUR), NOW, 48)).toEqual(at(72 * HOUR));
  });

  it('follows the setting it is given', () => {
    expect(extendedDeadline(at(-HOUR), NOW, 2)).toEqual(at(2 * HOUR));
  });
});
