import type { PaymentMethod } from '../payments/payment.entity';
import type { PaymentChoice } from '../pricing/quote';

/** One payment as an invoice lists it. */
export interface InvoicedPayment {
  amount: number;
  method: PaymentMethod;
  /** The day the money was sent, `2026-12-03`. */
  paidOn: string;
}

/**
 * Everything an invoice says, frozen when it is issued and stored as JSON (`invoices.snapshot`).
 * The invoice is always read from this and never rebuilt from the order, the catalogue or the
 * settings, which is why it cannot change afterwards. It holds data, not wording: the web app
 * writes the labels in Bahasa, so a sentence can be reworded without touching issued invoices.
 */
export interface InvoiceSnapshot {
  /** `FM/2026/0142/01` */
  number: string;
  orderCode: string;
  /** The instant it was issued, ISO 8601. */
  issuedAt: string;
  company: {
    name: string;
    address: string;
    bankName: string;
    bankAccount: string;
    bankHolder: string;
  };
  customer: {
    name: string;
    whatsapp: string;
    /** Who the invoice is made out to, when that is not the customer. */
    billingName: string | null;
    billingAddress: string | null;
  };
  event: {
    date: string;
    /** `HH:MM` */
    startTime: string;
    city: string;
    address: string;
  };
  items: {
    kind: 'package' | 'addon';
    label: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  total: number;
  payment: {
    choice: PaymentChoice;
    /** The deposit that locks the date. */
    dpRequired: number;
    /**
     * What to pay now. On the opening bill that is the deposit or the whole total; on the bill of
     * a payment it is what is still owed after that payment (0 when it was the last).
     */
    amountDueNow: number;
    /** For a deposit: when the rest is due. */
    balanceDueBy: string | null;
    /** When the unpaid order lapses, ISO 8601. */
    expiresAt: string;
  };
  /**
   * Only on the invoice of a payment (`/02` onwards): which payment this is, everything received so
   * far, and what is left. The opening bill has none. `paidInFull` is the LUNAS mark.
   */
  settlement?: {
    payment: InvoicedPayment;
    /** Every settled payment of the order up to and including this one, oldest first. */
    payments: InvoicedPayment[];
    totalPaid: number;
    balance: number;
    /** True when this payment cleared the balance: the invoice is marked LUNAS. */
    paidInFull: boolean;
  };
}

/** The snapshot of a payment's invoice: the same document, with its `settlement` part present. */
export type PaymentInvoiceSnapshot = InvoiceSnapshot &
  Required<Pick<InvoiceSnapshot, 'settlement'>>;
