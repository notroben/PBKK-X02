import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { StoredFile } from '../files/stored-file.entity';
import { rupiahColumn } from '../common/utils/money';
import { Order } from '../orders/order.entity';
import { User } from '../users/user.entity';

/**
 * Where a payment is in its life. A customer's proof starts `pending` and staff decide it; a payment
 * that staff record themselves is `settled` from the start. A `settled` payment that turns out to
 * have been recorded in error is `voided` by an admin: the row stays as a record, but its money
 * no longer counts.
 */
export enum PaymentStatus {
  Pending = 'pending',
  Settled = 'settled',
  Rejected = 'rejected',
  Voided = 'voided',
}

export enum PaymentMethod {
  BankTransfer = 'bank_transfer',
  Cash = 'cash',
  Other = 'other',
}

/**
 * Money that arrived (or is claimed to have) for one order. Only `settled` payments count towards
 * `orders.amount_paid`; a `pending` one is a customer's claim with a proof for staff to check.
 *
 * As with orders, the rules that must always hold are `CHECK`s as well as code: an amount above
 * zero, and a status that agrees with whether anyone has reviewed it.
 */
@Entity('payments')
// "The payments of this order", and "the proofs waiting for staff", oldest first: the verification queue.
@Index('payments_order_idx', ['orderId', 'createdAt'])
@Index('payments_pending_idx', ['createdAt'], {
  where: `"status" = 'pending'`,
})
@Check('payments_amount_chk', '"amount" > 0')
// Nobody has reviewed a payment exactly while it is pending.
@Check(
  'payments_reviewed_chk',
  `("status" = 'pending') = ("reviewed_at" IS NULL)`,
)
@Check(
  'payments_reviewer_chk',
  '("reviewed_by" IS NULL) = ("reviewed_at" IS NULL)',
)
// A reason is written exactly when the payment was rejected.
@Check(
  'payments_reject_reason_chk',
  `("status" = 'rejected') = ("reject_reason" IS NOT NULL)`,
)
// Who voided it, when and why are written together, exactly when the payment is voided.
@Check(
  'payments_voided_chk',
  `("status" = 'voided') = ("voided_at" IS NOT NULL)`,
)
@Check('payments_voider_chk', '("voided_by" IS NULL) = ("voided_at" IS NULL)')
@Check(
  'payments_void_reason_chk',
  '("void_reason" IS NULL) = ("voided_at" IS NULL)',
)
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  orderId: string;

  /** RESTRICT: an order with payments is history, and cannot be deleted. */
  @ManyToOne(() => Order, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({
    type: 'enum',
    enum: PaymentMethod,
    enumName: 'payment_method',
    default: PaymentMethod.BankTransfer,
  })
  method: PaymentMethod;

  /** Whole rupiah, above zero. */
  @Column({ type: 'bigint', transformer: rupiahColumn })
  amount: number;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'payment_status',
    default: PaymentStatus.Pending,
  })
  status: PaymentStatus;

  /** The day the money was sent, as the person who sent it says: a calendar day in Jakarta, `2026-12-03`. */
  @Column({ type: 'date' })
  paidOn: string;

  /** The proof the customer uploaded. Optional for a payment that staff recorded themselves. */
  @Column({ type: 'uuid', nullable: true })
  proofFileId: string | null;

  @ManyToOne(() => StoredFile, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'proof_file_id' })
  proofFile: StoredFile | null;

  /** Who created the row: the customer who uploaded the proof, or the staff member who recorded it. */
  @Column({ type: 'uuid' })
  submittedBy: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'submitted_by' })
  submitter: User;

  /** The staff member who approved or rejected it (or recorded it), and when. Both null while pending. */
  @Column({ type: 'uuid', nullable: true })
  reviewedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reviewed_by' })
  reviewer: User | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  /** Why it was rejected. The customer sees this. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  rejectReason: string | null;

  /** The admin who voided it, when, and why. All null unless the status is `voided`. */
  @Column({ type: 'uuid', nullable: true })
  voidedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'voided_by' })
  voider: User | null;

  @Column({ type: 'timestamptz', nullable: true })
  voidedAt: Date | null;

  /** For the team only: a customer is not shown it. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  voidReason: string | null;

  /** When it was submitted. Written from the `Clock`, so "oldest first" and the hourly limit follow the application's time. */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
