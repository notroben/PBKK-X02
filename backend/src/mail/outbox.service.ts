import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { Clock } from '../common/clock/clock';
import { EmailOutbox, OutboxStatus } from './email-outbox.entity';
import { MailTransport } from './mail-transport';
import type { EmailTemplate, OutgoingEmail } from './mail.types';
import { MAX_ATTEMPTS, retryDelayMs } from './retry-policy';
import { TemplateRenderer } from './template-renderer';

/** How many emails one run claims. A run is a database transaction, so it is kept short. */
const BATCH_SIZE = 20;
/** What the last failure said is kept for an admin, but a mail server's reply can be long. */
const MAX_ERROR_LENGTH = 500;

export interface OutboxRun {
  sent: number;
  /** Failed this time and will be tried again later. */
  retrying: number;
  /** Failed for the last time: marked `failed`, and no longer tried. */
  failed: number;
}

/**
 * The email outbox (design §8.1). A request never sends mail: it calls `enqueue` *inside the
 * transaction of the change it is about*, and a worker later calls `processDue` to send what is
 * waiting. The two halves are why an SMTP outage cannot fail a booking and why a rolled-back
 * booking sends nothing.
 */
@Injectable()
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly clock: Clock,
    private readonly renderer: TemplateRenderer,
    private readonly transport: MailTransport,
  ) {}

  /**
   * Writes an email to the outbox. Pass the `manager` of the transaction that makes the change the
   * email is about: the row then commits, or rolls back, together with that change.
   *
   * With a `dedupeKey`, a second email with the same key is dropped without an error
   * (`ON CONFLICT DO NOTHING`), so a request that is repeated cannot send the mail twice.
   */
  async enqueue<T extends EmailTemplate>(
    manager: EntityManager,
    email: OutgoingEmail<T>,
  ): Promise<void> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(EmailOutbox)
      .values({
        dedupeKey: email.dedupeKey ?? null,
        toEmail: email.to,
        template: email.template,
        // A JSON column: TypeORM's insert typing cannot see through `Record<string, unknown>`.
        payload:
          email.payload as QueryDeepPartialEntity<EmailOutbox>['payload'],
        // Due straight away. Time comes from the Clock, so a test can place a row in the past or future.
        nextAttemptAt: this.clock.now(),
      })
      .orIgnore()
      .execute();
  }

  /**
   * Sends the emails that are due. The rows are claimed with `FOR UPDATE SKIP LOCKED`: a second
   * worker running at the same moment (another instance of the app) skips the rows this one holds
   * instead of waiting for them, so no email is sent twice by two workers at once.
   *
   * A failed email is not lost: it waits for the next attempt (see `retry-policy.ts`), and after
   * the last one it is marked `failed` and stays in the table for an admin to see. If the process
   * dies half way, the transaction rolls back and the rows are simply due again: a mail can in
   * that case be sent twice, never zero times.
   */
  processDue(): Promise<OutboxRun> {
    return this.dataSource.transaction(async (manager) => {
      const now = this.clock.now();
      const due = await manager
        .getRepository(EmailOutbox)
        .createQueryBuilder('mail')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where('mail.status = :pending', { pending: OutboxStatus.Pending })
        .andWhere('mail.nextAttemptAt <= :now', { now })
        // The oldest first; the id only makes two equal times come out in a fixed order.
        .orderBy('mail.nextAttemptAt', 'ASC')
        .addOrderBy('mail.id', 'ASC')
        .limit(BATCH_SIZE)
        .getMany();

      const run: OutboxRun = { sent: 0, retrying: 0, failed: 0 };
      for (const mail of due) {
        try {
          const rendered = this.renderer.render(mail.template, mail.payload);
          await this.transport.send({ to: mail.toEmail, ...rendered });
          mail.status = OutboxStatus.Sent;
          mail.sentAt = now;
          mail.lastError = null;
          run.sent += 1;
        } catch (error) {
          this.recordFailure(mail, error, now, run);
        }
        await manager.save(mail);
      }
      return run;
    });
  }

  private recordFailure(
    mail: EmailOutbox,
    error: unknown,
    now: Date,
    run: OutboxRun,
  ): void {
    mail.attempts += 1;
    const reason = error instanceof Error ? error.message : String(error);
    mail.lastError = reason.slice(0, MAX_ERROR_LENGTH);

    const delay = retryDelayMs(mail.attempts);
    if (delay === null) {
      mail.status = OutboxStatus.Failed;
      run.failed += 1;
      this.logger.error(
        `Email ${mail.id} (${mail.template}) failed for good after ${MAX_ATTEMPTS} attempts: ${mail.lastError}`,
      );
    } else {
      mail.nextAttemptAt = new Date(now.getTime() + delay);
      run.retrying += 1;
      this.logger.warn(
        `Email ${mail.id} (${mail.template}) failed, attempt ${mail.attempts} of ${MAX_ATTEMPTS}: ${mail.lastError}`,
      );
    }
  }
}
