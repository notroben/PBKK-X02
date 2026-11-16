import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { OutboxService } from '../mail/outbox.service';

/** How often the outbox is looked at (design §8.3). */
export const OUTBOX_INTERVAL_MS = 30_000;

/**
 * The scheduled jobs. Each job is a plain method that does the work and nothing about *when*; the
 * decorator is only the trigger. That is why a test calls the method directly and never waits for
 * a timer. (The scheduler is not even loaded under `NODE_ENV=test`, see `AppModule`.)
 */
@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(private readonly outbox: OutboxService) {}

  /** Sends the emails that are due. A failure is logged, never thrown: the next tick tries again. */
  @Interval('send-due-emails', OUTBOX_INTERVAL_MS)
  async sendDueEmails(): Promise<void> {
    try {
      await this.outbox.processDue();
    } catch (error) {
      this.logger.error(
        'The email outbox run failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
