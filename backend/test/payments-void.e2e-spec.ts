import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { InvoicesService } from '../src/invoices/invoices.service';
import { type User, UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { countRows, resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import {
  approvePayment,
  orderWithProof,
  placeOrder,
  recordPayment,
  rejectPayment,
  resetStorage,
  uploadProof,
  voidPayment,
} from './helpers/payments';
import { createShop, EVENT_DATE, NOON_3_NOV, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe('Voiding a payment (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;
  let shop: Shop;
  let operator: User;
  let admin: User;
  let user: User;

  beforeAll(async () => {
    ({ app, dataSource, clock, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    await resetStorage();
    shop = await createShop(dataSource);
    ({ user: operator } = await createUser(dataSource, {
      role: UserRole.Operator,
    }));
    ({ user: admin } = await createUser(dataSource, { role: UserRole.Admin }));
    ({ user } = await createUser(dataSource));
  });

  afterAll(async () => {
    await app.close();
  });

  async function orderRow(orderId: string) {
    const [row] = await dataSource.query<
      {
        status: string;
        amount_paid: number;
        holds_date: boolean;
        expires_at: Date;
      }[]
    >(
      `SELECT status, amount_paid::int AS amount_paid, holds_date, expires_at FROM orders WHERE id = $1`,
      [orderId],
    );
    return row;
  }

  async function paymentRow(paymentId: string) {
    const [row] = await dataSource.query<
      {
        status: string;
        voided_by: string | null;
        voided_at: Date | null;
        void_reason: string | null;
        reviewed_by: string | null;
      }[]
    >(
      `SELECT status, voided_by, voided_at, void_reason, reviewed_by FROM payments WHERE id = $1`,
      [paymentId],
    );
    return row;
  }

  const invoicesOf = (orderId: string) =>
    dataSource.query<
      { seq: number; status: string; void_reason: string | null }[]
    >(
      `SELECT seq, status, void_reason FROM invoices WHERE order_id = $1 ORDER BY seq`,
      [orderId],
    );

  async function dayState(date = EVENT_DATE) {
    const response = await request(app.getHttpServer())
      .get(
        `${API}/locations/${shop.city.id}/availability?month=${date.slice(0, 7)}`,
      )
      .expect(200);
    return (response.body as { date: string; state: string }[]).find(
      (day) => day.date === date,
    )?.state;
  }

  const getOrder = (viewer: Pick<User, 'id' | 'role'>, id: string) =>
    request(app.getHttpServer())
      .get(`${API}/orders/${id}`)
      .set('Authorization', bearer(accessTokenFor(app, viewer)));

  /** An order whose deposit of Rp 500.000 has been approved: partially paid, the date locked. */
  async function paidDeposit() {
    const made = await orderWithProof(app, user, shop);
    await approvePayment(app, operator, made.paymentId).expect(200);
    return made;
  }

  /** The same order, then the rest (Rp 900.000) recorded: paid in full, invoices 01 to 03. */
  async function paidInFull() {
    const made = await paidDeposit();
    const rest = await recordPayment(app, operator, made.orderId, {
      amount: 900_000,
    }).expect(201);
    return { ...made, restId: (rest.body as { id: string }).id };
  }

  describe('who may void', () => {
    it('an admin may', async () => {
      const { paymentId } = await paidDeposit();

      await voidPayment(app, admin, paymentId).expect(200);
    });

    it.each([
      ['an operator', () => operator],
      ['the customer whose payment it is', () => user],
    ])('%s may not (403), and nothing changes', async (_name, who) => {
      const { orderId, paymentId } = await paidDeposit();

      const response = await voidPayment(app, who(), paymentId).expect(403);

      expect(response.body.code).toBe('FORBIDDEN');
      expect((await paymentRow(paymentId)).status).toBe('settled');
      expect((await orderRow(orderId)).holds_date).toBe(true);
    });

    it('nobody who is not signed in may (401)', async () => {
      const { paymentId } = await paidDeposit();

      await request(app.getHttpServer())
        .post(`${API}/admin/payments/${paymentId}/void`)
        .send({ reason: 'tanpa login' })
        .expect(401);
    });
  });

  describe('what may be voided', () => {
    it.each([
      ['no reason', {}, 'reason'],
      ['an empty reason', { reason: '   ' }, 'reason'],
      ['a reason of two letters', { reason: 'no' }, 'reason'],
      ['a reason of 301 letters', { reason: 'x'.repeat(301) }, 'reason'],
      ['a null reason', { reason: null }, 'reason'],
      [
        'a field it does not take',
        { reason: 'Salah catat.', amount: 1 },
        'amount',
      ],
    ])('%s is refused (400)', async (_name, body, field) => {
      const { paymentId } = await paidDeposit();

      const response = await voidPayment(app, admin, paymentId, body).expect(
        400,
      );

      expect(response.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
      expect((await paymentRow(paymentId)).status).toBe('settled');
    });

    it('a payment that does not exist: 404', async () => {
      const response = await voidPayment(
        app,
        admin,
        '00000000-0000-4000-8000-000000000000',
      ).expect(404);

      expect(response.body.code).toBe('PAYMENT_NOT_FOUND');
    });

    it('an id that is not a UUID: 400', async () => {
      await voidPayment(app, admin, 'bukan-uuid').expect(400);
    });

    it('a pending payment: 409 (it is rejected instead)', async () => {
      const { paymentId } = await orderWithProof(app, user, shop);

      const response = await voidPayment(app, admin, paymentId).expect(409);

      expect(response.body.code).toBe('PAYMENT_NOT_SETTLED');
      expect((await paymentRow(paymentId)).status).toBe('pending');
    });

    it('a rejected payment: 409', async () => {
      const { paymentId } = await orderWithProof(app, user, shop);
      await rejectPayment(app, operator, paymentId).expect(200);

      const response = await voidPayment(app, admin, paymentId).expect(409);

      expect(response.body.code).toBe('PAYMENT_NOT_SETTLED');
    });

    it('a voided payment, a second time: 409, and the first reason stays', async () => {
      const { paymentId } = await paidDeposit();
      await voidPayment(app, admin, paymentId, { reason: 'Pertama.' }).expect(
        200,
      );

      const response = await voidPayment(app, admin, paymentId, {
        reason: 'Kedua.',
      }).expect(409);

      expect(response.body.code).toBe('PAYMENT_NOT_SETTLED');
      expect((await paymentRow(paymentId)).void_reason).toBe('Pertama.');
    });

    it('a voided payment cannot be approved or rejected either', async () => {
      const { paymentId } = await paidDeposit();
      await voidPayment(app, admin, paymentId).expect(200);

      await approvePayment(app, operator, paymentId).expect(409);
      await rejectPayment(app, operator, paymentId).expect(409);
    });
  });

  describe('what it does', () => {
    it('records who, when and why, and keeps who had approved it', async () => {
      const { orderId, paymentId } = await paidDeposit();
      clock.advance('2h');

      const response = await voidPayment(app, admin, paymentId, {
        reason: '  Uang ini untuk pesanan lain.  ',
      }).expect(200);

      expect(response.body).toMatchObject({
        id: paymentId,
        status: 'voided',
        voidedAt: '2026-11-03T07:00:00.000Z',
        voidReason: 'Uang ini untuk pesanan lain.',
        order: { id: orderId, status: 'awaiting_payment', amountPaid: 0 },
      });
      expect(await paymentRow(paymentId)).toMatchObject({
        status: 'voided',
        voided_by: admin.id,
        void_reason: 'Uang ini untuk pesanan lain.',
        reviewed_by: operator.id,
      });
    });

    it('takes the money off the order and gives the day back', async () => {
      const { orderId, paymentId } = await paidDeposit();
      expect(await dayState()).toBe('full');

      await voidPayment(app, admin, paymentId).expect(200);

      expect(await orderRow(orderId)).toMatchObject({
        status: 'awaiting_payment',
        amount_paid: 0,
        holds_date: false,
      });
      expect(await dayState()).toBe('available');
    });

    it('lets another order take the day that was given back', async () => {
      const first = await orderWithProof(app, user, shop);
      const { user: other } = await createUser(dataSource);
      const second = await orderWithProof(app, other, shop);
      await approvePayment(app, operator, first.paymentId).expect(200);
      const refused = await approvePayment(
        app,
        operator,
        second.paymentId,
      ).expect(409);
      expect(refused.body.code).toBe('DATE_TAKEN');

      await voidPayment(app, admin, first.paymentId).expect(200);

      await approvePayment(app, operator, second.paymentId).expect(200);
      expect((await orderRow(second.orderId)).holds_date).toBe(true);
      expect((await orderRow(first.orderId)).holds_date).toBe(false);
    });

    it('voiding the balance of a paid order leaves it partially paid, still holding the date', async () => {
      const { orderId, restId } = await paidInFull();

      await voidPayment(app, admin, restId).expect(200);

      expect(await orderRow(orderId)).toMatchObject({
        status: 'partially_paid',
        amount_paid: 500_000,
        holds_date: true,
      });
      expect(await dayState()).toBe('full');
    });

    it('releases the date when what is left is below the deposit', async () => {
      // Rp 300.000 first (below the deposit), then Rp 200.000 that reaches it and locks the date.
      const { orderId, paymentId } = await orderWithProof(app, user, shop, {
        proof: { amount: 300_000 },
      });
      await approvePayment(app, operator, paymentId).expect(200);
      const second = await recordPayment(app, operator, orderId, {
        amount: 200_000,
      }).expect(201);
      expect((await orderRow(orderId)).holds_date).toBe(true);

      await voidPayment(app, admin, (second.body as { id: string }).id).expect(
        200,
      );

      expect(await orderRow(orderId)).toMatchObject({
        status: 'partially_paid',
        amount_paid: 300_000,
        holds_date: false,
      });
    });

    it('the order can be paid again, and locks its date again', async () => {
      const { orderId, paymentId } = await paidDeposit();
      await voidPayment(app, admin, paymentId).expect(200);

      await recordPayment(app, operator, orderId).expect(201);

      expect(await orderRow(orderId)).toMatchObject({
        status: 'partially_paid',
        amount_paid: 500_000,
        holds_date: true,
      });
    });

    it('a customer may cancel an order whose only payment was voided', async () => {
      const { orderId, paymentId } = await paidDeposit();
      await voidPayment(app, admin, paymentId).expect(200);

      await request(app.getHttpServer())
        .post(`${API}/orders/${orderId}/cancel`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .send({})
        .expect(200);
    });

    it('sends no email', async () => {
      const { paymentId } = await paidDeposit();
      const before = await countRows(dataSource, 'email_outbox');

      await voidPayment(app, admin, paymentId).expect(200);

      expect(await countRows(dataSource, 'email_outbox')).toBe(before);
    });
  });

  describe('the deadline of an order that is unpaid again', () => {
    it('gets a full validity period from the moment of the void', async () => {
      const { orderId, paymentId } = await paidDeposit();
      // Five days later: the 48 hours of the order are long over.
      clock.advance('5d');

      await voidPayment(app, admin, paymentId).expect(200);

      expect((await orderRow(orderId)).expires_at.toISOString()).toBe(
        '2026-11-10T05:00:00.000Z',
      );
    });

    it('is not moved while something is still paid', async () => {
      const { orderId, restId } = await paidInFull();
      const before = (await orderRow(orderId)).expires_at;
      clock.advance('5d');

      await voidPayment(app, admin, restId).expect(200);

      expect((await orderRow(orderId)).expires_at).toEqual(before);
    });
  });

  describe('invoices', () => {
    it('marks the payment’s invoice void, with the reason, and no other', async () => {
      const { orderId, restId } = await paidInFull();

      await voidPayment(app, admin, restId, { reason: 'Dobel catat.' }).expect(
        200,
      );

      expect(await invoicesOf(orderId)).toEqual([
        { seq: 1, status: 'issued', void_reason: null },
        { seq: 2, status: 'issued', void_reason: null },
        { seq: 3, status: 'void', void_reason: 'Dobel catat.' },
      ]);
    });

    it('never edits what the void invoice says, and no longer calls it paid in full', async () => {
      const { orderId, restId } = await paidInFull();
      const snapshotOf = async () => {
        const [row] = await dataSource.query<{ snapshot: unknown }[]>(
          `SELECT snapshot FROM invoices WHERE order_id = $1 AND seq = 3`,
          [orderId],
        );
        return row.snapshot;
      };
      const before = await snapshotOf();

      await voidPayment(app, admin, restId, { reason: 'Rahasia tim.' }).expect(
        200,
      );

      expect(await snapshotOf()).toEqual(before);
      const order = await getOrder(user, orderId).expect(200);
      expect(order.body.invoices[2]).toMatchObject({
        seq: 3,
        status: 'void',
        paidInFull: false,
      });

      // The invoice is still there to open, and the reason is not in it.
      const invoice = await request(app.getHttpServer())
        .get(`${API}/invoices/${order.body.invoices[2].id}`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);
      expect(invoice.body.status).toBe('void');
      expect(JSON.stringify(invoice.body)).not.toContain('Rahasia tim.');
    });

    it('does not reuse the number: the next payment takes the next one, and lists only what counts', async () => {
      const { orderId, restId } = await paidInFull();
      await voidPayment(app, admin, restId).expect(200);

      await recordPayment(app, operator, orderId, { amount: 900_000 }).expect(
        201,
      );

      expect((await invoicesOf(orderId)).map((i) => [i.seq, i.status])).toEqual(
        [
          [1, 'issued'],
          [2, 'issued'],
          [3, 'void'],
          [4, 'issued'],
        ],
      );
      const [latest] = await dataSource.query<
        {
          snapshot: {
            settlement: { payments: unknown[]; totalPaid: number };
          };
        }[]
      >(`SELECT snapshot FROM invoices WHERE order_id = $1 AND seq = 4`, [
        orderId,
      ]);
      expect(latest.snapshot.settlement.totalPaid).toBe(1_400_000);
      expect(latest.snapshot.settlement.payments).toHaveLength(2);
    });
  });

  describe('newest first', () => {
    it('refuses to void a payment while a newer one still counts', async () => {
      const { orderId, paymentId } = await paidInFull();

      const response = await voidPayment(app, admin, paymentId).expect(409);

      expect(response.body.code).toBe('PAYMENT_NOT_LATEST');
      expect((await paymentRow(paymentId)).status).toBe('settled');
      expect(await orderRow(orderId)).toMatchObject({
        status: 'paid',
        amount_paid: 1_400_000,
      });
      expect((await invoicesOf(orderId)).map((i) => i.status)).toEqual([
        'issued',
        'issued',
        'issued',
      ]);
    });

    it('allows it once the newer one is voided', async () => {
      const { orderId, paymentId, restId } = await paidInFull();
      await voidPayment(app, admin, restId).expect(200);

      await voidPayment(app, admin, paymentId).expect(200);

      expect(await orderRow(orderId)).toMatchObject({
        status: 'awaiting_payment',
        amount_paid: 0,
        holds_date: false,
      });
    });

    it('goes by what was accepted last, not by what was uploaded last', async () => {
      const order = await placeOrder(app, user, shop);
      const first = await uploadProof(app, user, order.id, {
        amount: 500_000,
      }).expect(201);
      clock.advance('1m');
      const second = await uploadProof(app, user, order.id, {
        amount: 100_000,
      }).expect(201);
      // The second upload is approved first, so the first upload is the newer payment.
      await approvePayment(app, operator, second.body.id).expect(200);
      await approvePayment(app, operator, first.body.id).expect(200);

      await voidPayment(app, admin, second.body.id).expect(409);
      await voidPayment(app, admin, first.body.id).expect(200);
      await voidPayment(app, admin, second.body.id).expect(200);
    });

    it('a pending or rejected proof uploaded later does not stand in the way', async () => {
      const { orderId, paymentId } = await paidDeposit();
      await uploadProof(app, user, orderId, { amount: 100_000 }).expect(201);

      await voidPayment(app, admin, paymentId).expect(200);
    });
  });

  describe('what a viewer is told', () => {
    it('staff read the reason on the order; the customer only that it was voided', async () => {
      const { orderId, paymentId } = await paidDeposit();
      await voidPayment(app, admin, paymentId, { reason: 'Rahasia.' }).expect(
        200,
      );

      const asStaff = await getOrder(operator, orderId).expect(200);
      const asCustomer = await getOrder(user, orderId).expect(200);

      expect(asStaff.body.payments[0]).toMatchObject({
        status: 'voided',
        voidReason: 'Rahasia.',
      });
      expect(asCustomer.body.payments[0]).toMatchObject({
        status: 'voided',
        voidedAt: '2026-11-03T05:00:00.000Z',
        voidReason: null,
      });
      expect(JSON.stringify(asCustomer.body)).not.toContain('Rahasia.');
    });

    it('the queue lists voided payments under their own status, with the reason', async () => {
      const { paymentId } = await paidDeposit();
      await voidPayment(app, admin, paymentId, { reason: 'Salah.' }).expect(
        200,
      );

      const response = await request(app.getHttpServer())
        .get(`${API}/staff/payments?status=voided`)
        .set('Authorization', bearer(accessTokenFor(app, operator)))
        .expect(200);

      expect(response.body.data).toEqual([
        expect.objectContaining({ id: paymentId, voidReason: 'Salah.' }),
      ]);
    });
  });

  describe('all or nothing', () => {
    it('a failure while marking the invoice leaves the payment, the order and the day as they were', async () => {
      const { orderId, paymentId } = await paidDeposit();
      const broken = jest
        .spyOn(app.get(InvoicesService), 'voidForPayment')
        .mockRejectedValueOnce(new Error('the invoice could not be written'));

      await voidPayment(app, admin, paymentId).expect(500);
      broken.mockRestore();

      expect((await paymentRow(paymentId)).status).toBe('settled');
      expect(await orderRow(orderId)).toMatchObject({
        status: 'partially_paid',
        amount_paid: 500_000,
        holds_date: true,
      });
      expect((await invoicesOf(orderId)).map((i) => i.status)).toEqual([
        'issued',
        'issued',
      ]);
    });
  });

  describe('two at once', () => {
    it('two admins voiding one payment: exactly one succeeds', async () => {
      const { orderId, paymentId } = await paidDeposit();

      const results = await Promise.all([
        voidPayment(app, admin, paymentId),
        voidPayment(app, admin, paymentId),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await orderRow(orderId)).amount_paid).toBe(0);
    });

    it('a void waits for whoever holds the order, and sees what they did', async () => {
      const { orderId, paymentId } = await paidDeposit();
      const runner = dataSource.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      let committed = false;
      try {
        await runner.query(`SELECT id FROM orders WHERE id = $1 FOR UPDATE`, [
          orderId,
        ]);
        let answered = false;
        const voiding = voidPayment(app, admin, paymentId).then((response) => {
          answered = true;
          return response;
        });
        await delay(300);
        // Queued behind the lock. Without it, it would have answered by now.
        expect(answered).toBe(false);

        // Meanwhile someone else voids it, and commits.
        await runner.query(
          `UPDATE payments SET status = 'voided', voided_at = now(), voided_by = $2, void_reason = 'duluan' WHERE id = $1`,
          [paymentId, admin.id],
        );
        await runner.commitTransaction();
        committed = true;

        const response = await voiding;
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('PAYMENT_NOT_SETTLED');
      } finally {
        if (!committed) await runner.rollbackTransaction();
        await runner.release();
      }
      expect((await paymentRow(paymentId)).void_reason).toBe('duluan');
    });
  });
});
