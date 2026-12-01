import type {
  InvoiceSnapshot,
  PaymentInvoiceSnapshot,
} from '../invoices/invoice-snapshot';

/** Every email the application can send. A template is a name, and the data it needs is in `EmailPayloads`. */
export const EMAIL_TEMPLATES = [
  'order-created',
  'proof-submitted',
  'payment-approved',
  'payment-rejected',
  'order-expired',
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

/** What each template is written from. Stored as JSON in the outbox row. */
export interface EmailPayloads {
  /** To each active staff member when a customer uploads a proof: "there is something to check". */
  'proof-submitted': {
    /** Where the verification queue is in the web app. */
    queueUrl: string;
    orderCode: string;
    customerName: string;
    /** Whole rupiah. */
    amount: number;
    /** The day the customer says they paid, `2026-12-03`. */
    paidOn: string;
    eventDate: string;
    city: string;
  };
  /** To the customer when a payment is accepted (or recorded by staff). */
  'payment-approved': {
    orderUrl: string;
    /** Whether the order now holds its date: this payment reached the deposit. */
    dateLocked: boolean;
    /**
     * The invoice this payment produced. Its `settlement` part says what was paid, what has been
     * received so far and what is left, so the email says exactly what the invoice froze.
     */
    invoice: PaymentInvoiceSnapshot;
  };
  /** To the customer when staff reject a proof, with the reason, so they can send another. */
  'payment-rejected': {
    orderUrl: string;
    orderCode: string;
    customerName: string;
    amount: number;
    paidOn: string;
    reason: string;
  };
  /** To the customer when an unpaid order lapses at its deadline. */
  'order-expired': {
    orderUrl: string;
    /** Where a new order is placed. */
    bookingUrl: string;
    orderCode: string;
    customerName: string;
    eventDate: string;
    city: string;
    /** The deadline that passed, ISO 8601. */
    expiredAt: string;
  };
  'order-created': {
    /** Where the customer can open the order in the web app. */
    orderUrl: string;
    /**
     * The opening invoice. It already holds everything the email says (who, when, what, how
     * much, where to pay), so the email shows the same facts the invoice froze.
     */
    invoice: InvoiceSnapshot;
  };
}

/** One email to put in the outbox. `T` ties the template to the data it needs, so a mismatch does not compile. */
export interface OutgoingEmail<T extends EmailTemplate = EmailTemplate> {
  to: string;
  template: T;
  payload: EmailPayloads[T];
  /**
   * Names the reason for the email (`order-created:<order id>`). Writing the same key twice
   * stores one message, so a retried request cannot email a customer twice.
   */
  dedupeKey?: string;
}

/** A finished email, ready for a mail server. */
export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface MailMessage extends RenderedEmail {
  to: string;
}
