import type { PaymentChoice } from '../pricing/quote';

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
    /** What to pay now. */
    amountDueNow: number;
    /** For a deposit: when the rest is due. */
    balanceDueBy: string | null;
    /** When the unpaid order lapses, ISO 8601. */
    expiresAt: string;
  };
}
