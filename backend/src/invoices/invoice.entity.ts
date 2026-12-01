import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Order } from '../orders/order.entity';
import { Payment } from '../payments/payment.entity';
import type { InvoiceSnapshot } from './invoice-snapshot';

export const INVOICE_NUMBER_UNIQUE = 'invoices_number_uq';
export const INVOICE_ORDER_SEQ_UNIQUE = 'invoices_order_seq_uq';
export const INVOICE_PAYMENT_UNIQUE = 'invoices_payment_uq';

/** `void` once the payment it records was voided. The document is kept, marked, and never edited. */
export enum InvoiceStatus {
  Issued = 'issued',
  Void = 'void',
}

/**
 * One bill for one order. The first (`seq` 1, written `/01`) is issued when the order is placed and
 * says how to pay. Each payment that is accepted then issues one more (`/02`, `/03` …), which says
 * what was paid and what is left; the one that clears the balance is marked LUNAS (paid in full).
 *
 * What the invoice says is frozen in `snapshot` at the moment it is issued, so a price change or a
 * new bank account never alters a document the customer already holds (design §5.6).
 */
@Entity('invoices')
@Unique(INVOICE_NUMBER_UNIQUE, ['number'])
// Two invoices of one order cannot share a sequence number, even when two requests race to issue one.
@Unique(INVOICE_ORDER_SEQ_UNIQUE, ['orderId', 'seq'])
// A payment has at most one invoice. (Opening bills have no payment: the nulls never collide.)
@Unique(INVOICE_PAYMENT_UNIQUE, ['paymentId'])
@Check('invoices_seq_chk', '"seq" >= 1')
// Only the opening bill has no payment, and it is always number 1.
@Check('invoices_payment_chk', '("payment_id" IS NULL) = ("seq" = 1)')
// A void invoice says why, and only a void one does.
@Check('invoices_void_chk', `("status" = 'void') = ("void_reason" IS NOT NULL)`)
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  orderId: string;

  /** RESTRICT: an order that has invoices is history, and cannot be deleted. */
  @ManyToOne(() => Order, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  /** 1 for the opening bill, then 2, 3 … for each payment. */
  @Column({ type: 'smallint' })
  seq: number;

  /** The payment this invoice records. `null` for the opening bill. */
  @Column({ type: 'uuid', nullable: true })
  paymentId: string | null;

  /** RESTRICT: a payment that has an invoice is history, and cannot be deleted. */
  @ManyToOne(() => Payment, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'payment_id' })
  payment: Payment | null;

  /** The order code with slashes and the sequence: `FM-2026-0142` becomes `FM/2026/0142/01`. */
  @Column({ type: 'varchar', length: 30 })
  number: string;

  @Column({ type: 'jsonb' })
  snapshot: InvoiceSnapshot;

  /** The one thing about an issued invoice that can change, and only from `issued` to `void`. */
  @Column({
    type: 'enum',
    enum: InvoiceStatus,
    enumName: 'invoice_status',
    default: InvoiceStatus.Issued,
  })
  status: InvoiceStatus;

  /** Copied from the voided payment. For the team: the API does not send it with the invoice. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  voidReason: string | null;

  /** From the `Clock`, the same instant that is written inside the snapshot. */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  issuedAt: Date;
}
