import type { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import type { EmailPayloads } from '../src/mail/mail.types';
import { OutboxService } from '../src/mail/outbox.service';
import { TasksService } from '../src/tasks/tasks.service';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import type { FakeMailTransport } from './helpers/fake-mail-transport';
import { createShop, NOON_3_NOV, orderBody, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

interface OutboxRow {
  id: string;
  to_email: string;
  status: string;
  attempts: number;
  next_attempt_at: Date;
  last_error: string | null;
  sent_at: Date | null;
}

/** The space after "Rp" can be a non-breaking space; `\s` matches it. */
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('The email outbox (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let mail: FakeMailTransport;
  let resetThrottle: () => void;
  let outbox: OutboxService;
  let shop: Shop;

  async function placeOrder(overrides: Record<string, unknown> = {}) {
    const { user } = await createUser(dataSource, {
      email: `budi${Math.random().toString(36).slice(2, 8)}@example.com`,
    });
    const response = await request(app.getHttpServer())
      .post(`${API}/orders`)
      .set('Authorization', bearer(accessTokenFor(app, user)))
      .send(orderBody(shop, overrides))
      .expect(201);
    return { user, order: response.body as { id: string; code: string } };
  }

  const rows = () =>
    dataSource.query<
      OutboxRow[]
    >(`SELECT id, to_email, status, attempts, next_attempt_at, last_error, sent_at
         FROM email_outbox ORDER BY created_at, id`);

  async function samplePayload(): Promise<EmailPayloads['order-created']> {
    const [row] = await dataSource.query<
      { payload: EmailPayloads['order-created'] }[]
    >(`SELECT payload FROM email_outbox LIMIT 1`);
    return row.payload;
  }

  /** `count` more emails, due now, written the way the application writes them. */
  async function queueMore(count: number) {
    const payload = await samplePayload();
    for (let i = 0; i < count; i++) {
      await dataSource.transaction((manager) =>
        outbox.enqueue(manager, {
          to: `extra${i}@example.com`,
          template: 'order-created',
          payload,
          dedupeKey: `extra:${i}`,
        }),
      );
    }
  }

  beforeAll(async () => {
    ({ app, dataSource, clock, mail, resetThrottle } = await createTestApp());
    outbox = app.get(OutboxService);
  });

  beforeEach(async () => {
    resetThrottle();
    mail.reset();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    shop = await createShop(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('sending the order email', () => {
    it('writes the email the customer reads: who, what, when, how much and where to pay', async () => {
      const { user, order } = await placeOrder({
        addons: [{ code: 'extra-hour', qty: 1 }],
        paymentChoice: 'dp',
      });

      const run = await outbox.processDue();

      expect(run).toEqual({ sent: 1, retrying: 0, failed: 0 });
      expect(mail.sent).toHaveLength(1);
      const message = mail.sent[0];
      expect(message.to).toBe(user.email);
      expect(message.subject).toBe(`Pesananmu ${order.code} sudah kami terima`);
      for (const body of [plain(message.html), plain(message.text)]) {
        expect(body).toContain('Budi Santoso');
        expect(body).toContain(order.code);
        expect(body).toContain('Sabtu, 12 Desember 2026');
        expect(body).toContain('19:00');
        expect(body).toContain('Surabaya');
        expect(body).toContain('Gedung Serbaguna, Jl. Contoh No. 5, Surabaya');
        expect(body).toContain('Basic 2 Jam');
        expect(body).toContain('Tambah durasi');
        expect(body).toContain('Rp 1.750.000');
        expect(body).toContain('Rp 500.000');
        expect(body).toContain('Rabu, 9 Desember 2026');
        expect(body).toContain('Bank Contoh');
        expect(body).toContain('0000 0000 00');
        expect(body).toContain('FM/2026/0001/01');
        expect(body).toContain(`http://localhost:5173/pesanan/${order.id}`);
        expect(body).toContain('5 November 2026 pukul 12.00 WIB');
      }
    });

    it('says plainly that the date is not locked yet', async () => {
      await placeOrder();

      await outbox.processDue();

      for (const body of [mail.sent[0].html, mail.sent[0].text]) {
        expect(plain(body).toLowerCase()).toContain(
          'tanggal acaramu belum terkunci',
        );
      }
    });

    it('a customer paying in full is told to transfer the whole price, with no balance date', async () => {
      await placeOrder({ paymentChoice: 'full' });

      await outbox.processDue();

      const text = plain(mail.sent[0].text);
      expect(text).toContain('bayar lunas');
      expect(text).toContain('Transfer Rp 1.400.000');
      expect(text).not.toContain('sisanya');
    });

    it('a customer paying a deposit is told the deposit and the date of the rest', async () => {
      await placeOrder({ paymentChoice: 'dp' });

      await outbox.processDue();

      const text = plain(mail.sent[0].text);
      expect(text).toContain('bayar DP');
      expect(text).toContain('Transfer Rp 500.000 sekarang');
      expect(text).toContain('sisanya paling lambat Rabu, 9 Desember 2026');
    });

    it('marks the row sent, once, and does not send it again', async () => {
      await placeOrder();

      await outbox.processDue();
      const second = await outbox.processDue();

      const [row] = await rows();
      expect(row).toMatchObject({
        status: 'sent',
        attempts: 0,
        last_error: null,
      });
      expect(row.sent_at?.toISOString()).toBe('2026-11-03T05:00:00.000Z');
      expect(second).toEqual({ sent: 0, retrying: 0, failed: 0 });
      expect(mail.sent).toHaveLength(1);
    });

    it('shows a name written as HTML as text, and not as markup', async () => {
      await placeOrder({ customerName: '<script>alert(1)</script>' });

      await outbox.processDue();

      const { html, text } = mail.sent[0];
      expect(html).not.toContain('<script>');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      // A plain-text mail has no markup to escape, and "&" must stay "&".
      expect(text).toContain('<script>alert(1)</script>');
    });

    it('keeps an ampersand in an address as it was written, in the text version', async () => {
      await placeOrder({ eventAddress: 'Taman Bunga & Kolam, Surabaya' });

      await outbox.processDue();

      expect(mail.sent[0].text).toContain('Taman Bunga & Kolam, Surabaya');
      expect(mail.sent[0].html).toContain('Taman Bunga &amp; Kolam, Surabaya');
    });

    it('the subject is one line, whatever the data holds', async () => {
      await placeOrder();
      const payload = await samplePayload();
      await dataSource.query(`DELETE FROM email_outbox`);
      payload.invoice.orderCode = 'FM-2026-\n0001';
      await dataSource.transaction((manager) =>
        outbox.enqueue(manager, {
          to: 'a@example.com',
          template: 'order-created',
          payload,
        }),
      );

      await outbox.processDue();

      expect(mail.sent[0].subject).toBe(
        'Pesananmu FM-2026- 0001 sudah kami terima',
      );
    });
  });

  describe('writing to the outbox', () => {
    it('rolls back with the transaction it was written in: no change, no email', async () => {
      await placeOrder();
      const payload = await samplePayload();
      await dataSource.query(`DELETE FROM email_outbox`);

      await expect(
        dataSource.transaction(async (manager) => {
          await outbox.enqueue(manager, {
            to: 'a@example.com',
            template: 'order-created',
            payload,
            dedupeKey: 'k',
          });
          throw new Error('the change failed after the email was queued');
        }),
      ).rejects.toThrow('the change failed');

      await expect(rows()).resolves.toEqual([]);
      await outbox.processDue();
      expect(mail.attempts).toHaveLength(0);
    });

    it('writing the same reason twice stores one email', async () => {
      await placeOrder();
      const payload = await samplePayload();
      await dataSource.query(`DELETE FROM email_outbox`);

      for (let i = 0; i < 2; i++) {
        await dataSource.transaction((manager) =>
          outbox.enqueue(manager, {
            to: 'a@example.com',
            template: 'order-created',
            payload,
            dedupeKey: 'order-created:same',
          }),
        );
      }

      await expect(rows()).resolves.toHaveLength(1);
    });

    it('emails with no key are never taken for duplicates of each other', async () => {
      await placeOrder();
      const payload = await samplePayload();
      await dataSource.query(`DELETE FROM email_outbox`);

      for (let i = 0; i < 2; i++) {
        await dataSource.transaction((manager) =>
          outbox.enqueue(manager, {
            to: 'a@example.com',
            template: 'order-created',
            payload,
          }),
        );
      }

      await expect(rows()).resolves.toHaveLength(2);
    });

    it('an email due in the future waits for its time', async () => {
      await placeOrder();
      await dataSource.query(
        `UPDATE email_outbox SET next_attempt_at = '2026-11-03T06:00:00Z'`,
      );

      await expect(outbox.processDue()).resolves.toMatchObject({ sent: 0 });
      clock.set('2026-11-03T05:59:59Z');
      await expect(outbox.processDue()).resolves.toMatchObject({ sent: 0 });
      clock.set('2026-11-03T06:00:00Z');
      await expect(outbox.processDue()).resolves.toMatchObject({ sent: 1 });
    });
  });

  describe('when the mail server fails', () => {
    it('a booking is not lost: the order is saved, and the email waits for a retry', async () => {
      mail.failNext(1);
      const { user, order } = await placeOrder();

      await outbox.processDue();

      const [row] = await rows();
      expect(row).toMatchObject({ status: 'pending', attempts: 1 });
      expect(row.last_error).toBe('connect ECONNREFUSED 127.0.0.1:1025');
      expect(row.next_attempt_at.toISOString()).toBe(
        '2026-11-03T05:01:00.000Z',
      );
      await request(app.getHttpServer())
        .get(`${API}/orders/${order.id}`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);
    });

    it('is not tried again before the wait is over, and then succeeds', async () => {
      mail.failNext(1);
      await placeOrder();
      await outbox.processDue();

      clock.set('2026-11-03T05:00:59Z');
      await outbox.processDue();
      expect(mail.attempts).toHaveLength(1);

      clock.set('2026-11-03T05:01:00Z');
      const run = await outbox.processDue();

      expect(run).toEqual({ sent: 1, retrying: 0, failed: 0 });
      expect(mail.sent).toHaveLength(1);
      const [row] = await rows();
      expect(row).toMatchObject({
        status: 'sent',
        attempts: 1,
        last_error: null,
      });
    });

    it('waits one minute, then five, then thirty, then two hours', async () => {
      mail.failNext(99);
      await placeOrder();
      const waits: number[] = [];

      for (let attempt = 1; attempt <= 4; attempt++) {
        const before = clock.now();
        await outbox.processDue();
        const [row] = await rows();
        expect(row.attempts).toBe(attempt);
        waits.push((row.next_attempt_at.getTime() - before.getTime()) / 60_000);
        clock.set(row.next_attempt_at);
      }

      expect(waits).toEqual([1, 5, 30, 120]);
    });

    it('gives up after the fifth failure, and then leaves it alone for good', async () => {
      mail.failNext(99, 'mailbox unavailable');
      await placeOrder();

      for (let attempt = 1; attempt <= 4; attempt++) {
        await outbox.processDue();
        clock.set((await rows())[0].next_attempt_at);
      }
      const last = await outbox.processDue();

      expect(last).toEqual({ sent: 0, retrying: 0, failed: 1 });
      const [row] = await rows();
      expect(row).toMatchObject({
        status: 'failed',
        attempts: 5,
        last_error: 'mailbox unavailable',
      });
      expect(mail.attempts).toHaveLength(5);

      clock.advance('30d');
      await outbox.processDue();
      expect(mail.attempts).toHaveLength(5);
    });

    it('a failure that comes back right is forgotten: the last error is cleared once it is sent', async () => {
      mail.failNext(2);
      await placeOrder();
      await outbox.processDue();
      clock.set((await rows())[0].next_attempt_at);
      await outbox.processDue();
      expect((await rows())[0].last_error).not.toBeNull();
      clock.set((await rows())[0].next_attempt_at);

      await outbox.processDue();

      await expect(rows()).resolves.toEqual([
        expect.objectContaining({
          status: 'sent',
          attempts: 2,
          last_error: null,
        }),
      ]);
    });

    it('keeps only the start of a very long error message', async () => {
      mail.failNext(1, 'x'.repeat(5_000));
      await placeOrder();

      await outbox.processDue();

      expect((await rows())[0].last_error).toHaveLength(500);
    });

    it('an email for a template that does not exist fails like any other, instead of stopping the rest', async () => {
      await placeOrder();
      await dataSource.query(
        `INSERT INTO email_outbox (to_email, template, payload, next_attempt_at)
         VALUES ('x@example.com', 'no-such-template', '{}', '2026-11-03T04:00:00Z')`,
      );

      const run = await outbox.processDue();

      expect(run).toEqual({ sent: 1, retrying: 1, failed: 0 });
      const [broken] = await dataSource.query<{ last_error: string }[]>(
        `SELECT last_error FROM email_outbox WHERE template = 'no-such-template'`,
      );
      expect(broken.last_error).toContain('Unknown email template');
    });

    it('data missing a field the template names fails too, and does not send half an email', async () => {
      await dataSource.query(
        `INSERT INTO email_outbox (to_email, template, payload, next_attempt_at)
         VALUES ('x@example.com', 'order-created', '{"orderUrl": "http://x", "invoice": {}}', '2026-11-03T04:00:00Z')`,
      );

      const run = await outbox.processDue();

      expect(run).toMatchObject({ sent: 0, retrying: 1 });
      expect(mail.attempts).toHaveLength(0);
    });
  });

  describe('several at once', () => {
    it('sends twenty in a run and the rest in the next', async () => {
      await placeOrder();
      await queueMore(24);

      const first = await outbox.processDue();
      const second = await outbox.processDue();

      expect(first.sent).toBe(20);
      expect(second.sent).toBe(5);
      expect(mail.sent).toHaveLength(25);
    });

    it('the oldest waiting email goes first', async () => {
      await placeOrder();
      await queueMore(2);
      await dataSource.query(
        `UPDATE email_outbox SET next_attempt_at = '2026-11-03T01:00:00Z' WHERE to_email = 'extra1@example.com'`,
      );
      await dataSource.query(
        `UPDATE email_outbox SET next_attempt_at = '2026-11-03T02:00:00Z' WHERE to_email = 'extra0@example.com'`,
      );

      await outbox.processDue();

      expect(mail.sent.slice(0, 2).map((message) => message.to)).toEqual([
        'extra1@example.com',
        'extra0@example.com',
      ]);
    });

    it('two workers at the same moment send every email once, never twice', async () => {
      await placeOrder();
      await queueMore(15);

      const runs = await Promise.all([
        outbox.processDue(),
        outbox.processDue(),
      ]);

      expect(runs[0].sent + runs[1].sent).toBe(16);
      expect(mail.sent).toHaveLength(16);
      expect(new Set(mail.sent.map((message) => message.to)).size).toBe(16);
    });

    it('a row another worker holds is skipped, not waited for', async () => {
      await placeOrder();
      await queueMore(2);
      // Another worker is part-way through sending one of them.
      const other = dataSource.createQueryRunner();
      await other.connect();
      await other.startTransaction();
      await other.query(
        `SELECT id FROM email_outbox WHERE to_email = 'extra0@example.com' FOR UPDATE`,
      );

      const started = Date.now();
      const run = await outbox.processDue();
      const waited = Date.now() - started;

      expect(run.sent).toBe(2);
      expect(mail.sent.map((message) => message.to)).not.toContain(
        'extra0@example.com',
      );
      // It did not queue up behind the lock (which is never released during this call).
      expect(waited).toBeLessThan(2_000);

      await other.rollbackTransaction();
      await other.release();
      await expect(outbox.processDue()).resolves.toMatchObject({ sent: 1 });
      expect(mail.sent.map((message) => message.to)).toContain(
        'extra0@example.com',
      );
    });

    it('a run that fails is logged and swallowed by the job, and the email is still there for the next run', async () => {
      await placeOrder();
      const failing = jest
        .spyOn(outbox, 'processDue')
        .mockRejectedValueOnce(new Error('the database went away'));

      await expect(
        app.get(TasksService).sendDueEmails(),
      ).resolves.toBeUndefined();
      failing.mockRestore();

      await expect(outbox.processDue()).resolves.toMatchObject({ sent: 1 });
    });
  });

  describe('the timer', () => {
    it('does the work of a run, through the job a timer would call', async () => {
      await placeOrder();

      await app.get(TasksService).sendDueEmails();

      expect(mail.sent).toHaveLength(1);
    });

    it('is not even loaded while the tests run, so no timer can fire in the middle of one', () => {
      expect(() => app.get(SchedulerRegistry, { strict: false })).toThrow();
    });
  });
});
