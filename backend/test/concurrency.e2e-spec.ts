import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { addDays } from '../src/common/utils/wib-time';
import { type User, UserRole } from '../src/users/user.entity';
import { countRows, resetDatabase } from './helpers/database';
import { createSlot, createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import type { FakeMailTransport } from './helpers/fake-mail-transport';
import {
  approvePayment,
  orderWithProof,
  placeOrder,
  rejectPayment,
  resetStorage,
  uploadProof,
} from './helpers/payments';
import { createShop, NOON_3_NOV, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The reason this project exists: two customers order the last place on a day, both pay, and staff
 * approve both proofs at the same moment. Exactly one may get the day. These tests do not hope the
 * race happens: the ones that run requests together repeat it many times, and the lock tests hold a
 * row from a second database connection so that the order of events is fixed instead of lucky.
 */
describe('Payments under concurrency (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let mail: FakeMailTransport;
  let resetThrottle: () => void;
  let shop: Shop;
  let staff: User;

  beforeAll(async () => {
    ({ app, dataSource, clock, mail, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    mail.reset();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    await resetStorage();
    shop = await createShop(dataSource);
    ({ user: staff } = await createUser(dataSource, {
      role: UserRole.Operator,
    }));
  });

  afterAll(async () => {
    await app.close();
  });

  const customer = async () => (await createUser(dataSource)).user;

  const holders = async (date: string) =>
    dataSource
      .query(
        `SELECT count(*)::int AS n FROM orders WHERE location_id = $1 AND event_date = $2 AND holds_date`,
        [shop.city.id, date],
      )
      .then((rows: { n: number }[]) => rows[0].n);

  /** Every status an approval can answer with, in order of arrival. */
  const statuses = (results: { status: number }[]) =>
    results.map((result) => result.status).sort((a, b) => a - b);

  describe('two orders, one place', () => {
    it('exactly one of two simultaneous approvals gets the day, every time (12 rounds on fresh days)', async () => {
      const wins: number[] = [];
      for (let round = 0; round < 12; round++) {
        const date = addDays('2026-12-01', round);
        const a = await orderWithProof(app, await customer(), shop, {
          orderOverrides: { eventDate: date },
        });
        const b = await orderWithProof(app, await customer(), shop, {
          orderOverrides: { eventDate: date },
        });

        const results = await Promise.all([
          approvePayment(app, staff, a.paymentId),
          approvePayment(app, staff, b.paymentId),
        ]);

        expect(statuses(results)).toEqual([200, 409]);
        const loser = results.find((result) => result.status === 409);
        expect(loser?.body.code).toBe('DATE_TAKEN');
        expect(await holders(date)).toBe(1);
        wins.push(results[0].status === 200 ? 0 : 1);
      }
      // Either side may win a given round; it only matters that there is always exactly one.
      expect(wins).toHaveLength(12);
    });

    it('the loser is left exactly as it was: pending, unpaid, without an invoice or an email', async () => {
      const date = '2026-12-10';
      const a = await orderWithProof(app, await customer(), shop, {
        orderOverrides: { eventDate: date },
      });
      const b = await orderWithProof(app, await customer(), shop, {
        orderOverrides: { eventDate: date },
      });

      const results = await Promise.all([
        approvePayment(app, staff, a.paymentId),
        approvePayment(app, staff, b.paymentId),
      ]);

      const loserIndex = results[0].status === 409 ? 0 : 1;
      const loser = [a, b][loserIndex];
      const [order] = await dataSource.query(
        `SELECT status, amount_paid::int AS amount_paid, holds_date FROM orders WHERE id = $1`,
        [loser.orderId],
      );
      const [payment] = await dataSource.query(
        `SELECT status FROM payments WHERE id = $1`,
        [loser.paymentId],
      );
      const invoices = await dataSource.query(
        `SELECT 1 FROM invoices WHERE order_id = $1`,
        [loser.orderId],
      );
      expect(order).toEqual({
        status: 'awaiting_payment',
        amount_paid: 0,
        holds_date: false,
      });
      expect(payment.status).toBe('pending');
      expect(invoices).toHaveLength(1); // only the opening bill
      const approved = await dataSource.query(
        `SELECT 1 FROM email_outbox WHERE template = 'payment-approved'`,
      );
      expect(approved).toHaveLength(1); // the winner's only
    });

    it.each([
      [2, 3, [200, 200, 409]],
      [3, 5, [200, 200, 200, 409, 409]],
    ])(
      'a city with %i places and %i orders for one day: as many win as there are places',
      async (capacity, orders, expected) => {
        await dataSource.query(
          `UPDATE locations SET daily_capacity = $1 WHERE id = $2`,
          [capacity, shop.city.id],
        );
        const proofs = [];
        for (let i = 0; i < orders; i++) {
          proofs.push(await orderWithProof(app, await customer(), shop));
        }

        const results = await Promise.all(
          proofs.map((p) => approvePayment(app, staff, p.paymentId)),
        );

        expect(statuses(results)).toEqual(expected);
        expect(await holders('2026-12-12')).toBe(capacity);
      },
    );

    it('a day nobody has touched yet (so no row to lock exists) is just as safe', async () => {
      expect(await countRows(dataSource, 'availability_slots')).toBe(0);
      const date = '2026-12-20';
      const a = await orderWithProof(app, await customer(), shop, {
        orderOverrides: { eventDate: date },
      });
      const b = await orderWithProof(app, await customer(), shop, {
        orderOverrides: { eventDate: date },
      });
      const c = await orderWithProof(app, await customer(), shop, {
        orderOverrides: { eventDate: date },
      });
      expect(await countRows(dataSource, 'availability_slots')).toBe(0);

      const results = await Promise.all(
        [a, b, c].map((p) => approvePayment(app, staff, p.paymentId)),
      );

      expect(statuses(results)).toEqual([200, 409, 409]);
      expect(await countRows(dataSource, 'availability_slots')).toBe(1); // one row, however many raced to make it
    });

    it('different days do not wait for each other and do not interfere', async () => {
      const proofs = [];
      for (let i = 0; i < 4; i++) {
        proofs.push(
          await orderWithProof(app, await customer(), shop, {
            orderOverrides: { eventDate: addDays('2026-12-01', i) },
          }),
        );
      }

      const results = await Promise.all(
        proofs.map((p) => approvePayment(app, staff, p.paymentId)),
      );

      expect(statuses(results)).toEqual([200, 200, 200, 200]);
    });

    it('a closed day refuses every claim, however many arrive at once', async () => {
      const proofs = [];
      for (let i = 0; i < 3; i++) {
        proofs.push(await orderWithProof(app, await customer(), shop));
      }
      await createSlot(dataSource, shop.city, '2026-12-12', {
        isBlocked: true,
      });

      const results = await Promise.all(
        proofs.map((p) => approvePayment(app, staff, p.paymentId)),
      );

      expect(statuses(results)).toEqual([409, 409, 409]);
      expect(results.every((r) => r.body.code === 'DATE_CLOSED')).toBe(true);
      expect(await holders('2026-12-12')).toBe(0);
    });
  });

  describe('one payment, many hands', () => {
    it('two simultaneous approvals of one payment count it once', async () => {
      const { orderId, paymentId } = await orderWithProof(
        app,
        await customer(),
        shop,
      );

      const results = await Promise.all([
        approvePayment(app, staff, paymentId),
        approvePayment(app, staff, paymentId),
      ]);

      expect(statuses(results)).toEqual([200, 409]);
      expect(results.find((r) => r.status === 409)?.body.code).toBe(
        'PAYMENT_NOT_PENDING',
      );
      const [order] = await dataSource.query(
        `SELECT amount_paid::int AS amount_paid FROM orders WHERE id = $1`,
        [orderId],
      );
      expect(order.amount_paid).toBe(500_000);
      expect(
        await dataSource.query(`SELECT 1 FROM invoices WHERE order_id = $1`, [
          orderId,
        ]),
      ).toHaveLength(2);
      expect(
        await dataSource.query(
          `SELECT 1 FROM email_outbox WHERE template = 'payment-approved'`,
        ),
      ).toHaveLength(1);
    });

    it('an approval and a rejection of the same proof at once: one of them wins, the other is refused', async () => {
      const { orderId, paymentId } = await orderWithProof(
        app,
        await customer(),
        shop,
      );

      const results = await Promise.all([
        approvePayment(app, staff, paymentId),
        rejectPayment(app, staff, paymentId),
      ]);

      expect(statuses(results)).toEqual([200, 409]);
      const [payment] = await dataSource.query(
        `SELECT status FROM payments WHERE id = $1`,
        [paymentId],
      );
      const [order] = await dataSource.query(
        `SELECT amount_paid::int AS amount_paid FROM orders WHERE id = $1`,
        [orderId],
      );
      // Whichever won, the money agrees with the decision.
      expect(order.amount_paid).toBe(
        payment.status === 'settled' ? 500_000 : 0,
      );
    });

    it('two proofs that together are more than the price: the money never goes past the total', async () => {
      const user = await customer();
      const order = await placeOrder(app, user, shop);
      const a = await uploadProof(app, user, order.id, {
        amount: 1_000_000,
      }).expect(201);
      const b = await uploadProof(app, user, order.id, {
        amount: 1_000_000,
      }).expect(201);

      const results = await Promise.all([
        approvePayment(app, staff, a.body.id),
        approvePayment(app, staff, b.body.id),
      ]);

      expect(statuses(results)).toEqual([200, 422]);
      expect(results.find((r) => r.status === 422)?.body.code).toBe(
        'AMOUNT_EXCEEDS_BALANCE',
      );
      const [row] = await dataSource.query(
        `SELECT amount_paid::int AS amount_paid FROM orders WHERE id = $1`,
        [order.id],
      );
      expect(row.amount_paid).toBe(1_000_000);
    });

    it('proofs that together pay exactly the price: the order ends up paid, with the invoices numbered 02 and 03', async () => {
      const user = await customer();
      const order = await placeOrder(app, user, shop);
      const a = await uploadProof(app, user, order.id, {
        amount: 700_000,
      }).expect(201);
      const b = await uploadProof(app, user, order.id, {
        amount: 700_000,
      }).expect(201);

      const results = await Promise.all([
        approvePayment(app, staff, a.body.id),
        approvePayment(app, staff, b.body.id),
      ]);

      expect(statuses(results)).toEqual([200, 200]);
      const [row] = await dataSource.query(
        `SELECT status, amount_paid::int AS amount_paid, holds_date FROM orders WHERE id = $1`,
        [order.id],
      );
      expect(row).toEqual({
        status: 'paid',
        amount_paid: 1_400_000,
        holds_date: true,
      });
      const numbers = await dataSource.query(
        `SELECT seq FROM invoices WHERE order_id = $1 ORDER BY seq`,
        [order.id],
      );
      expect(numbers.map((n: { seq: number }) => n.seq)).toEqual([1, 2, 3]);
    });
  });

  describe('the locks themselves, with the order of events fixed', () => {
    /**
     * A second database connection that holds a transaction open, so a test can say "while
     * someone else is in the middle of something, the request arrives".
     */
    async function inAnotherTransaction<T>(
      work: (
        query: (sql: string, params?: unknown[]) => Promise<unknown>,
        release: () => Promise<void>,
      ) => Promise<T>,
    ): Promise<T> {
      const runner = dataSource.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      let finished = false;
      const release = async () => {
        if (finished) return;
        finished = true;
        await runner.commitTransaction();
      };
      try {
        return await work((sql, params) => runner.query(sql, params), release);
      } finally {
        if (!finished) await runner.rollbackTransaction();
        await runner.release();
      }
    }

    it('an approval waits for whoever holds the order, then sees the order as it has become', async () => {
      const { orderId, paymentId } = await orderWithProof(
        app,
        await customer(),
        shop,
      );

      await inAnotherTransaction(async (query, release) => {
        // Someone else is in the middle of changing this order: they hold its row.
        await query(`SELECT id FROM orders WHERE id = $1 FOR UPDATE`, [
          orderId,
        ]);

        let answered = false;
        const approval = approvePayment(app, staff, paymentId).then(
          (response) => {
            answered = true;
            return response;
          },
        );
        await delay(300);
        // It is queued behind the lock. Without `FOR UPDATE` on the order it would have answered by now.
        expect(answered).toBe(false);

        await query(`UPDATE orders SET status = 'expired' WHERE id = $1`, [
          orderId,
        ]);
        await release();

        // Now it proceeds, reads the order as it is *now* (expired), and refuses. Having read the
        // order before the lock, it would have taken money for an order that had lapsed.
        const response = await approval;
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('ORDER_NOT_PAYABLE');
      });

      const [order] = await dataSource.query(
        `SELECT amount_paid::int AS amount_paid FROM orders WHERE id = $1`,
        [orderId],
      );
      expect(order.amount_paid).toBe(0);
    });

    it('an approval waits for whoever is counting the day, and counts after them', async () => {
      const date = '2026-12-12';
      const first = await orderWithProof(app, await customer(), shop);
      const second = await orderWithProof(app, await customer(), shop);
      await createSlot(dataSource, shop.city, date); // the row everyone locks

      await inAnotherTransaction(async (query, release) => {
        // Someone else holds the day's row: they are, right now, deciding who gets the place.
        await query(
          `SELECT id FROM availability_slots WHERE location_id = $1 AND date = $2 FOR UPDATE`,
          [shop.city.id, date],
        );

        let answered = false;
        const approval = approvePayment(app, staff, first.paymentId).then(
          (response) => {
            answered = true;
            return response;
          },
        );
        await delay(300);
        // Without the lock on the day it would not wait: it would count, find room and take the place.
        expect(answered).toBe(false);

        // They give the place to the other order, and let go.
        await query(
          `UPDATE orders SET holds_date = true, amount_paid = 500000, status = 'partially_paid' WHERE id = $1`,
          [second.orderId],
        );
        await release();

        // The waiting approval now counts *after* that, finds the day full, and is refused.
        const response = await approval;
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('DATE_TAKEN');
      });

      const [order] = await dataSource.query(
        `SELECT holds_date FROM orders WHERE id = $1`,
        [first.orderId],
      );
      expect(order.holds_date).toBe(false);
      expect(await holders(date)).toBe(1);
    });

    it('a claim that finds the place still free takes it once the other let go without taking it', async () => {
      const date = '2026-12-12';
      const first = await orderWithProof(app, await customer(), shop);
      await createSlot(dataSource, shop.city, date);

      await inAnotherTransaction(async (query, release) => {
        await query(
          `SELECT id FROM availability_slots WHERE location_id = $1 AND date = $2 FOR UPDATE`,
          [shop.city.id, date],
        );
        let answered = false;
        const approval = approvePayment(app, staff, first.paymentId).then(
          (response) => {
            answered = true;
            return response;
          },
        );
        await delay(300);
        expect(answered).toBe(false);

        await release(); // nothing changed while they held it

        expect((await approval).status).toBe(200);
      });

      expect(await holders(date)).toBe(1);
    });

    it('a proof being uploaded waits for the order, and is refused if the order was cancelled meanwhile', async () => {
      const user = await customer();
      const order = await placeOrder(app, user, shop);

      await inAnotherTransaction(async (query, release) => {
        await query(`SELECT id FROM orders WHERE id = $1 FOR UPDATE`, [
          order.id,
        ]);

        let answered = false;
        const upload = uploadProof(app, user, order.id).then((response) => {
          answered = true;
          return response;
        });
        await delay(300);
        expect(answered).toBe(false);

        await query(
          `UPDATE orders SET status = 'cancelled', cancelled_at = now() WHERE id = $1`,
          [order.id],
        );
        await release();

        const response = await upload;
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('ORDER_NOT_PAYABLE');
      });

      expect(await countRows(dataSource, 'payments')).toBe(0);
    });
  });
});
