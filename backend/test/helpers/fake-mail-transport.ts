import { MailTransport } from '../../src/mail/mail-transport';
import type { MailMessage } from '../../src/mail/mail.types';

/**
 * Stands in for the mail server. It keeps every message it was asked to send, so a test can read
 * the email a customer would have received, and it can be told to fail, to try the outbox's retries.
 * No test needs SMTP, and none must ever reach a real mail server.
 */
export class FakeMailTransport extends MailTransport {
  /** Every message delivered since the last `reset`. */
  readonly sent: MailMessage[] = [];

  /** Every message it was asked to send, delivered or not. */
  readonly attempts: MailMessage[] = [];

  private failures = 0;
  private failureMessage = 'connect ECONNREFUSED 127.0.0.1:1025';

  /** The next `times` messages fail instead of being delivered. */
  failNext(times: number, message?: string): void {
    this.failures = times;
    if (message !== undefined) this.failureMessage = message;
  }

  reset(): void {
    this.sent.length = 0;
    this.attempts.length = 0;
    this.failures = 0;
  }

  send(message: MailMessage): Promise<void> {
    this.attempts.push(message);
    if (this.failures > 0) {
      this.failures -= 1;
      return Promise.reject(new Error(this.failureMessage));
    }
    this.sent.push(message);
    return Promise.resolve();
  }
}
