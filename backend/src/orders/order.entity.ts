import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { rupiahColumn } from '../common/utils/money';
import { Location } from '../locations/location.entity';
import { PAYMENT_CHOICES, type PaymentChoice } from '../pricing/quote';
import { User } from '../users/user.entity';
import { OrderItem } from './order-item.entity';

export const ORDER_CODE_UNIQUE = 'orders_code_uq';
/** The index the calendar counts through: the orders that hold a day, by city and date (design §4.4). */
export const ORDER_SLOT_INDEX = 'orders_slot_idx';
/** The index the expiry sweep reads: orders still waiting for their first payment, by deadline. */
export const ORDER_EXPIRY_INDEX = 'orders_expiry_idx';

/**
 * Where an order is in its life (design §5.3). All five exist in the database, since they are the
 * vocabulary of the state machine. An order is placed `awaiting_payment`; verified payments move it
 * to `partially_paid` and `paid` (`deriveStatus`); a customer can `cancel` it while nothing is paid.
 * One that is still unpaid when its deadline passes becomes `expired` (`OrderExpiryService`).
 */
export enum OrderStatus {
  AwaitingPayment = 'awaiting_payment',
  PartiallyPaid = 'partially_paid',
  Paid = 'paid',
  Cancelled = 'cancelled',
  Expired = 'expired',
}

/**
 * One booking: a package (and its add-ons) for one event, in one city, on one day. An order copies
 * everything it needs from the catalogue when it is placed (code, label, price), so editing the
 * catalogue later never changes an order that already exists.
 *
 * Most of the rules of design §4.4 are `CHECK`s here, not just code: the application is careful,
 * and the database is what makes sure a bug cannot write a row that breaks them.
 */
@Entity('orders')
@Unique(ORDER_CODE_UNIQUE, ['code'])
@Index('orders_user_idx', ['userId', 'createdAt'])
@Index('orders_event_date_idx', ['eventDate'])
// Counting "how many orders hold this day" (`DateHolds`, and the lock in design §5.4) reads only
// the orders that do hold one, so the index holds only those.
@Index(ORDER_SLOT_INDEX, ['locationId', 'eventDate'], {
  where: '"holds_date" = true',
})
// The expiry sweep looks every minute for the few orders that are overdue among all of them.
@Index(ORDER_EXPIRY_INDEX, ['expiresAt'], {
  where: `"status" = 'awaiting_payment' AND "holds_date" = false`,
})
@Check('orders_total_chk', '"total" >= 0')
@Check('orders_dp_required_chk', '"dp_required" BETWEEN 0 AND "total"')
@Check('orders_amount_paid_chk', '"amount_paid" BETWEEN 0 AND "total"')
// An order holds its day only once enough has been paid. (Design §4.4 also lets an admin hold a
// day for a client who pays later; that story is not built, so it is not in the rule yet.)
@Check(
  'orders_holds_date_chk',
  'NOT "holds_date" OR "amount_paid" >= "dp_required"',
)
// The status of an order that has been paid on agrees with its money (design §5.3: status is derived
// from the settled sum). `awaiting_payment` is not tied to "nothing paid" here: a cancel is judged by
// the money as well as by the label, and a test relies on that being possible to say.
@Check('orders_paid_chk', '"status" <> \'paid\' OR "amount_paid" = "total"')
@Check(
  'orders_partially_paid_chk',
  '"status" <> \'partially_paid\' OR ("amount_paid" > 0 AND "amount_paid" < "total")',
)
// A balance date exists exactly when the customer chose to pay a deposit.
@Check(
  'orders_balance_due_chk',
  '("payment_choice" = \'dp\') = ("balance_due_by" IS NOT NULL)',
)
@Check(
  'orders_cancelled_chk',
  '("status" = \'cancelled\') = ("cancelled_at" IS NOT NULL)',
)
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** What people say and write: `FM-2026-0142`. From a database sequence, so it never repeats. */
  @Column({ type: 'varchar', length: 20 })
  code: string;

  /** Who placed it. RESTRICT: an account with orders cannot be deleted. */
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  /** Who the team contacts about this event. Written per order: it need not be the account's own. */
  @Column({ type: 'varchar', length: 100 })
  customerName: string;

  @Column({ type: 'varchar', length: 15 })
  customerWhatsapp: string;

  /** Who the invoice is made out to, when that is not the customer. */
  @Column({ type: 'varchar', length: 100, nullable: true })
  billingName: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  billingAddress: string | null;

  @Column({ type: 'uuid' })
  locationId: string;

  /** RESTRICT: a city that has orders cannot be deleted (`409 IN_USE`, once cities can be edited). */
  @ManyToOne(() => Location, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'location_id' })
  location: Location;

  /** A calendar day in Jakarta, text like `2026-12-12`. */
  @Column({ type: 'date' })
  eventDate: string;

  /** Jakarta time of day, `HH:MM:SS` as PostgreSQL writes it. */
  @Column({ type: 'time' })
  eventStartTime: string;

  @Column({ type: 'varchar', length: 300 })
  eventAddress: string;

  @Column({
    type: 'enum',
    enum: OrderStatus,
    enumName: 'order_status',
    default: OrderStatus.AwaitingPayment,
  })
  status: OrderStatus;

  /** The sum of the items, whole rupiah. */
  @Column({ type: 'bigint', transformer: rupiahColumn })
  total: number;

  @Column({
    type: 'enum',
    enum: PAYMENT_CHOICES,
    enumName: 'payment_choice',
  })
  paymentChoice: PaymentChoice;

  /**
   * The deposit that locks the date, fixed when the order was placed: `min(DP_MINIMUM, total)`.
   * It is copied, not recomputed, so changing the setting cannot change what an order already owes.
   */
  @Column({ type: 'bigint', transformer: rupiahColumn })
  dpRequired: number;

  /** The sum of the settled payments. Only `settlePayment` changes it, under the order's row lock. */
  @Column({ type: 'bigint', transformer: rupiahColumn, default: 0 })
  amountPaid: number;

  /** For a deposit: the day the rest is due. `null` when the customer pays in full. */
  @Column({ type: 'date', nullable: true })
  balanceDueBy: string | null;

  /**
   * When the order lapses if nothing has been paid on it. Set when it is placed, and moved later
   * when a staff decision leaves it unpaid again (a rejected proof, a voided payment).
   */
  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  /**
   * Whether this order takes one of its day's places. False until its verified payments reach
   * `dpRequired` (design §5.4); an unpaid order holds nothing, so two people can both order the
   * last place and the first to pay gets it.
   */
  @Column({ type: 'boolean', default: false })
  holdsDate: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  cancelReason: string | null;

  /** The lines of the order, package first. Loaded only when asked for. */
  @OneToMany(() => OrderItem, (item) => item.order)
  items: OrderItem[];

  /**
   * When the order was placed. The service writes it from the `Clock` rather than leaving it to the
   * database, so that "newest first" and the hourly order limit follow the time the application
   * believes it is (a test moves that time; the database's own clock cannot be moved).
   */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
