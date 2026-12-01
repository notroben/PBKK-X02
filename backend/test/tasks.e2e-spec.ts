import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { OutboxService } from '../src/mail/outbox.service';
import { OrderStatus } from '../src/orders/order.entity';
import {
  EXPIRY_BATCH_SIZE,
  OrderExpiryService,
} from '../src/orders/order-expiry.service';
import { TasksService } from '../src/tasks/tasks.service';
import { type User, UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { countRows, resetDatabase } from './helpers/database';
import { createLocation, createOrder, createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import type { FakeMailTransport } from './helpers/fake-mail-transport';
import {
  approvePayment,
  orderWithProof,
  placeOrder,
  recordPayment,
  rejectPayment,
  resetStorage,
  uploadProof,
} from './helpers/payments';
import { createShop, NOON_3_NOV, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** An order placed at noon on 3 November lapses 48 hours later: noon on the 5th. */
const DEADLINE = '2026-11-05T05:00:00.000Z';

describe('Expiring unpaid orders (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let mail: FakeMailTransport;
  let resetThrottle: () => void;
  let expiry: OrderExpiryService;
  let shop: Shop;
  let operator: User;
  let user: User;

  beforeAll(async () => {
    ({ app, dataSource, clock, mail, resetThrottle } = await createTestApp());
    expiry = app.get(OrderExpiryService);
  });

  beforeEach(async () => {
    resetThrottle();
    mail.reset();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    await resetStorage();
    shop = await createShop(dataSource);
    ({ user: operator } = await createUser(dataSource, {
      role: UserRole.Operator,
    }));
    ({ user } = await createUser(dataSource, { email: 'budi@example.com' }));
  });

  afterAll(async () => {
    await app.close();
  });

  const pastDeadline = () => clock.set('2026-11-05T05:00:01.000Z');

  async function statusOf(orderId: string) {
    const [row] = await dataSource.query<{ status: string }[]>(
      `SELECT status FROM orders WHERE id = $1`,
      [orderId],
    );
    return row.status;
  }

  async function deadlineOf(orderId: string) {
    const [row] = await dataSource.query<{ expires_at: Date }[]>(
      `SELECT expires_at FROM orders WHERE id = $1`,
      [orderId],
    );
    return row.expires_at.toISOString();
  }

  const expiredEmails = () =>
    dataSource.query<
      { to_email: string; dedupe_key: string; payload: object }[]
    >(
      `SELECT to_email, dedupe_key, payload FROM email_outbox WHERE template = 'order-expired' ORDER BY to_email`,
    );

  describe('an order nobody paid', () => {
    it('is expired once its deadline has passed, and the customer is told', async () => {
      const order = await placeOrder(app, user, shop);
      expect(await deadlineOf(order.id)).toBe(DEADLINE);
      pastDeadline();

      await expect(expiry.expireDue()).resolves.toBe(1);

      expect(await statusOf(order.id)).toBe('expired');
      expect(await expiredEmails()).toEqual([
        {
          to_email: 'budi@example.com',
          dedupe_key: `order-expired:${order.id}`,
          payload: {
            orderUrl: `http://localhost:5173/pesanan/${order.id}`,
            bookingUrl: 'http://localhost:5173/pesan',
            orderCode: order.code,
            customerName: expect.any(String),
            eventDate: '2026-12-12',
            city: 'Surabaya',
            expiredAt: DEADLINE,
          },
        },
      ]);
    });

    it('sends an email that says what happened, in Bahasa', async () => {
      const order = await placeOrder(app, user, shop);
      pastDeadline();
      await expiry.expireDue();
      mail.reset();

      await app.get(OutboxService).processDue();

      const sent = mail.sent.find((message) =>
        message.subject.includes('kedaluwarsa'),
      );
      expect(sent?.subject).toBe(`Pesanan ${order.code} sudah kedaluwarsa`);
      for (const body of [sent?.html, sent?.text]) {
        expect(body).toContain(order.code);
        expect(body).toContain('Sabtu, 12 Desember 2026');
        expect(body).toContain('Surabaya');
        expect(body).toContain('5 November 2026');
        expect(body).toContain('http://localhost:5173/pesan');
      }
    });

    it.each([
      ['a second before the deadline', '2026-11-05T04:59:59.000Z'],
      ['exactly at the deadline', DEADLINE],
    ])('is left alone %s', async (_when, now) => {
      const order = await placeOrder(app, user, shop);
      clock.set(now);

      await expect(expiry.expireDue()).resolves.toBe(0);

      expect(await statusOf(order.id)).toBe('awaiting_payment');
      expect(await expiredEmails()).toEqual([]);
    });

    it('is expired once, however often the job runs', async () => {
      await placeOrder(app, user, shop);
      pastDeadline();

      await expiry.expireDue();
      await expect(expiry.expireDue()).resolves.toBe(0);

      expect(await expiredEmails()).toHaveLength(1);
    });

    it('is expired by the scheduled job', async () => {
      const order = await placeOrder(app, user, shop);
      pastDeadline();

      await app.get(TasksService).expireOrders();

      expect(await statusOf(order.id)).toBe('expired');
    });

    it('cannot be paid, recorded on or cancelled afterwards', async () => {
      const order = await placeOrder(app, user, shop);
      pastDeadline();
      await expiry.expireDue();
      const paidOn = { paidOn: '2026-11-05' };

      const upload = await uploadProof(app, user, order.id, paidOn).expect(409);
      const record = await recordPayment(
        app,
        operator,
        order.id,
        paidOn,
      ).expect(409);
      const cancel = await request(app.getHttpServer())
        .post(`${API}/orders/${order.id}/cancel`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .send({})
        .expect(409);

      expect(upload.body.code).toBe('ORDER_NOT_PAYABLE');
      expect(record.body.code).toBe('ORDER_NOT_PAYABLE');
      expect(cancel.body.code).toBe('ORDER_NOT_CANCELLABLE');
    });

    it('shows as expired to its owner', async () => {
      const order = await placeOrder(app, user, shop);
      pastDeadline();
      await expiry.expireDue();

      const response = await request(app.getHttpServer())
        .get(`${API}/orders?status=expired`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);

      expect(response.body.data).toEqual([
        expect.objectContaining({ id: order.id, status: 'expired' }),
      ]);
    });
  });

  describe('what never expires', () => {
    it('an order with a proof waiting, however late', async () => {
      const { orderId } = await orderWithProof(app, user, shop);
      clock.advance('30d');

      await expect(expiry.expireDue()).resolves.toBe(0);

      expect(await statusOf(orderId)).toBe('awaiting_payment');
    });

    it('an order that was paid something, even below the deposit', async () => {
      const { orderId, paymentId } = await orderWithProof(app, user, shop, {
        proof: { amount: 100_000 },
      });
      await approvePayment(app, operator, paymentId).expect(200);
      clock.advance('30d');

      await expect(expiry.expireDue()).resolves.toBe(0);

      expect(await statusOf(orderId)).toBe('partially_paid');
    });

    it.each([
      ['holds its date', { holdsDate: true, amountPaid: 500_000 }],
      ['has money on it, whatever its label', { amountPaid: 1 }],
      ['is paid', { status: OrderStatus.Paid, amountPaid: 1_400_000 }],
      [
        'is cancelled',
        { status: OrderStatus.Cancelled, cancelledAt: new Date(NOON_3_NOV) },
      ],
    ])('an order that %s', async (_what, overrides) => {
      const order = await createOrder(dataSource, user, shop.city, {
        expiresAt: new Date(NOON_3_NOV),
        ...overrides,
      });
      pastDeadline();

      await expect(expiry.expireDue()).resolves.toBe(0);

      expect(await statusOf(order.id)).not.toBe('expired');
    });
  });

  describe('a rejected proof', () => {
    it('does not keep the order open for ever: it gives a new deadline instead', async () => {
      const { orderId, paymentId } = await orderWithProof(app, user, shop);
      // The proof waits past the first deadline, and is then turned down.
      clock.set('2026-11-07T05:00:00Z');
      await rejectPayment(app, operator, paymentId).expect(200);

      expect(await deadlineOf(orderId)).toBe('2026-11-09T05:00:00.000Z');
      await expect(expiry.expireDue()).resolves.toBe(0);

      clock.set('2026-11-09T05:00:01Z');
      await expect(expiry.expireDue()).resolves.toBe(1);
      expect(await statusOf(orderId)).toBe('expired');
    });

    it('never moves a deadline earlier, and moves it when little time is left', async () => {
      const { orderId, paymentId } = await orderWithProof(app, user, shop);
      clock.advance('1h');

      await rejectPayment(app, operator, paymentId).expect(200);

      expect(await deadlineOf(orderId)).toBe('2026-11-05T06:00:00.000Z');
    });

    it('leaves the deadline of a partly paid order alone', async () => {
      const { orderId, paymentId } = await orderWithProof(app, user, shop);
      await approvePayment(app, operator, paymentId).expect(200);
      const second = await uploadProof(app, user, orderId, {
        amount: 100_000,
      }).expect(201);
      clock.advance('10d');

      await rejectPayment(app, operator, second.body.id).expect(200);

      expect(await deadlineOf(orderId)).toBe(DEADLINE);
    });
  });

  describe('judged under the lock', () => {
    it('re-checks the order itself: one that is not due is left alone', async () => {
      const order = await placeOrder(app, user, shop);

      await expect(expiry.expireOne(order.id)).resolves.toBe(false);
      expect(await statusOf(order.id)).toBe('awaiting_payment');
    });

    it('re-checks for a proof: one that arrived after the order was listed keeps it open', async () => {
      const { orderId } = await orderWithProof(app, user, shop);
      pastDeadline();

      await expect(expiry.expireOne(orderId)).resolves.toBe(false);
      expect(await statusOf(orderId)).toBe('awaiting_payment');
    });

    it('does nothing for an order that does not exist', async () => {
      await expect(
        expiry.expireOne('00000000-0000-4000-8000-000000000000'),
      ).resolves.toBe(false);
    });

    it('skips an order somebody else is changing, without waiting, and takes it next time', async () => {
      const order = await placeOrder(app, user, shop);
      pastDeadline();
      const runner = dataSource.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        await runner.query(`SELECT id FROM orders WHERE id = $1 FOR UPDATE`, [
          order.id,
        ]);

        // Without `skip_locked` this would wait for the other transaction, which is still open.
        const first = await Promise.race([
          expiry.expireDue(),
          delay(2000).then(() => 'still waiting'),
        ]);

        expect(first).toBe(0);
        expect(await statusOf(order.id)).toBe('awaiting_payment');
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
      await expect(expiry.expireDue()).resolves.toBe(1);
    });

    it('two sweeps at once expire an order once and write one email', async () => {
      await placeOrder(app, user, shop);
      pastDeadline();

      const counts = await Promise.all([
        expiry.expireDue(),
        expiry.expireDue(),
      ]);

      expect(counts[0] + counts[1]).toBe(1);
      expect(await expiredEmails()).toHaveLength(1);
    });
  });

  describe('failures and batches', () => {
    it('the status and the email are saved together, or neither is', async () => {
      const order = await placeOrder(app, user, shop);
      pastDeadline();
      const broken = jest
        .spyOn(app.get(OutboxService), 'enqueue')
        .mockRejectedValueOnce(new Error('the outbox could not be written'));

      await expect(expiry.expireDue()).resolves.toBe(0);
      broken.mockRestore();

      expect(await statusOf(order.id)).toBe('awaiting_payment');
      expect(await expiredEmails()).toEqual([]);
      await expect(expiry.expireDue()).resolves.toBe(1);
    });

    it('one order that fails does not hold back the others', async () => {
      const first = await placeOrder(app, user, shop);
      clock.advance('1m');
      const second = await placeOrder(app, user, shop, {
        eventDate: '2026-12-13',
      });
      clock.advance('3d');
      const broken = jest
        .spyOn(app.get(OutboxService), 'enqueue')
        .mockRejectedValueOnce(new Error('only the first'));

      await expect(expiry.expireDue()).resolves.toBe(1);
      broken.mockRestore();

      // The oldest deadline is handled first, so it is the one that met the failure.
      expect(await statusOf(first.id)).toBe('awaiting_payment');
      expect(await statusOf(second.id)).toBe('expired');
    });

    it('a failing run of the job is logged, not thrown', async () => {
      const broken = jest
        .spyOn(expiry, 'expireDue')
        .mockRejectedValueOnce(new Error('the database is away'));

      await expect(
        app.get(TasksService).expireOrders(),
      ).resolves.toBeUndefined();
      broken.mockRestore();
    });

    it('a whole batch of old orders with waiting proofs does not hold up the rest', async () => {
      const city = await createLocation(dataSource, { slug: 'kota-bukti' });
      for (let i = 0; i < EXPIRY_BATCH_SIZE; i += 1) {
        const waiting = await createOrder(dataSource, user, city, {
          // Older deadlines than the order below, so they would be listed first.
          expiresAt: new Date('2026-10-01T00:00:00Z'),
        });
        await dataSource.query(
          `INSERT INTO payments (order_id, amount, paid_on, submitted_by) VALUES ($1, 500000, '2026-11-03', $2)`,
          [waiting.id, user.id],
        );
      }
      const overdue = await createOrder(dataSource, user, city, {
        expiresAt: new Date(NOON_3_NOV),
      });
      pastDeadline();

      await expect(expiry.expireDue()).resolves.toBe(1);

      expect(await statusOf(overdue.id)).toBe('expired');
    });

    it('takes one batch per run, and the rest on the next', async () => {
      const city = await createLocation(dataSource, { slug: 'kota-lain' });
      for (let i = 0; i < EXPIRY_BATCH_SIZE + 3; i += 1) {
        await createOrder(dataSource, user, city, {
          expiresAt: new Date(NOON_3_NOV),
        });
      }
      pastDeadline();

      await expect(expiry.expireDue()).resolves.toBe(EXPIRY_BATCH_SIZE);
      await expect(expiry.expireDue()).resolves.toBe(3);
      expect(await countRows(dataSource, 'email_outbox')).toBe(
        EXPIRY_BATCH_SIZE + 3,
      );
    });
  });
});
