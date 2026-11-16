import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export const OUTBOX_DEDUPE_UNIQUE = 'email_outbox_dedupe_uq';

export enum OutboxStatus {
  Pending = 'pending',
  Sent = 'sent',
  Failed = 'failed',
}

/**
 * An email that has been decided on but not necessarily sent. A request never talks to the mail
 * server: it writes a row here in the same transaction as the change that caused it, and a worker
 * sends the rows later (design §8.1). That way a mail outage cannot fail a booking, a rolled-back
 * order sends nothing, and a committed order cannot lose its email.
 */
@Entity('email_outbox')
// A message that is written twice for the same reason is stored once: `order-created:<order id>`.
// A row without a key (null) is never a duplicate of anything, since nulls do not collide.
@Unique(OUTBOX_DEDUPE_UNIQUE, ['dedupeKey'])
// The worker only ever looks for what is due, so the index holds only the pending rows.
@Index('email_outbox_due_idx', ['nextAttemptAt'], {
  where: `"status" = 'pending'`,
})
export class EmailOutbox {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  dedupeKey: string | null;

  @Column({ type: 'varchar', length: 254 })
  toEmail: string;

  /** Which template to render, such as `order-created`. */
  @Column({ type: 'varchar', length: 60 })
  template: string;

  /**
   * Everything the template needs, fixed when the row was written. The mail is rendered from this
   * at send time, never from the live database, so a retry sends what the first attempt would have.
   */
  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({
    type: 'enum',
    enum: OutboxStatus,
    enumName: 'outbox_status',
    default: OutboxStatus.Pending,
  })
  status: OutboxStatus;

  /** How many times sending has been tried and failed. */
  @Column({ type: 'int', default: 0 })
  attempts: number;

  /** Not tried before this moment: the back-off after a failure moves it into the future. */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  nextAttemptAt: Date;

  /** What the last failure said (cut short). Visible to admins; never shown to customers. */
  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
