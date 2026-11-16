import type { InvoiceSnapshot } from '../invoices/invoice-snapshot';

/** Every email the application can send. A template is a name, and the data it needs is in `EmailPayloads`. */
export const EMAIL_TEMPLATES = ['order-created'] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

/** What each template is written from. Stored as JSON in the outbox row. */
export interface EmailPayloads {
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
