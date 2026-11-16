import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { EnvironmentVariables } from '../config/env.validation';
import type { MailMessage } from './mail.types';

/**
 * The only thing that talks to a mail server. The outbox hands it a finished message and it either
 * delivers it or throws; deciding what to do about a failure is the outbox's job.
 *
 * It is an abstract class so a test can bind one that records what would have been sent (or fails
 * on purpose), the way `Clock` is replaced: no test needs a mail server.
 */
export abstract class MailTransport {
  abstract send(message: MailMessage): Promise<void>;
}

/** Sends through SMTP. In development the server is Mailpit, which catches everything. */
@Injectable()
export class SmtpMailTransport extends MailTransport {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    super();
    this.from = config.get('MAIL_FROM', { infer: true });
    this.transporter = createTransport({
      host: config.get('SMTP_HOST', { infer: true }),
      port: config.get('SMTP_PORT', { infer: true }),
      // A mail server that stops answering must not hold the outbox worker (and the database
      // rows it has locked) for minutes. The message is retried later.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
  }
}
