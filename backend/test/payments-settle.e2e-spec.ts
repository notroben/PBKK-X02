import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { OutboxService } from '../src/mail/outbox.service';
import { type User, UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { countRows, resetDatabase } from './helpers/database';
import { createPackage, createSlot, createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import type { FakeMailTransport } from './helpers/fake-mail-transport';
import {
  approvePayment,
  orderWithProof,
  pdfFile,
  placeOrder,
  recordPayment,
  rejectPayment,
  resetStorage,
  storedFiles,
  uploadProof,
} from './helpers/payments';
import { createShop, EVENT_DATE, NOON_3_NOV, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

describe('Deciding payments and locking the date (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let mail: FakeMailTransport;
  let resetThrottle: () => void;
  let shop: Shop;
  let operator: User;
  let admin: User;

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
    ({ user: operator } = await createUser(dataSource, {
      role: UserRole.Operator,
      email: 'operator@fotompel.test',
    }));
    ({ user: admin } = await createUser(dataSource, {
      role: UserRole.Admin,
      email: 'admin@fotompel.test',
    }));
  });

  afterAll(async () => {
    await app.close();
  });

  const customer = async (overrides: Parameters<typeof createUser>[1] = {}) =>
    (await createUser(dataSource, overrides)).user;

  /** The order and the calendar as the database holds them. */
  async function orderRow(orderId: string) {
    const [row] = await dataSource.query(
      `SELECT status, amount_paid::int AS amount_paid, holds_date FROM orders WHERE id = $1`,
      [orderId],
    );
    return row as { status: string; amount_paid: number; holds_date: boolean };
  }
  async function paymentRow(paymentId: string) {
    const [row] = await dataSource.query(
      `SELECT status, reviewed_by, reviewed_at, reject_reason FROM payments WHERE id = $1`,
      [paymentId],
    );
    return row as {
      status: string;
      reviewed_by: string | null;
      reviewed_at: Date | null;
      reject_reason: string | null;
    };
  }
  const invoiceCount = (orderId: string) =>
    dataSource
      .query(`SELECT count(*)::int AS n FROM invoices WHERE order_id = $1`, [
        orderId,
      ])
      .then((rows: { n: number }[]) => rows[0].n);
  const emailsOf = (template: string) =>
    dataSource.query<
      { to_email: string; dedupe_key: string; payload: Record<string, any> }[]
    >(
      `SELECT to_email, dedupe_key, payload FROM email_outbox WHERE template = $1 ORDER BY to_email`,
      [template],
    );

  async function dayState(date = EVENT_DATE, city = shop.city.id) {
    const response = await request(app.getHttpServer())
      .get(`${API}/locations/${city}/availability?month=${date.slice(0, 7)}`)
      .expect(200);
    return response.body.find((day: { date: string }) => day.date === date)
      ?.state;
  }

  const getOrder = (viewer: Pick<User, 'id' | 'role'>, id: string) =>
    request(app.getHttpServer())
      .get(`${API}/orders/${id}`)
      .set('Authorization', bearer(accessTokenFor(app, viewer)));

  // ================================================================================================

  describe('who may decide', () => {
    it.each([
      ['an operator', () => operator],
      ['an admin', () => admin],
    ])('%s may approve and reject', async (_name, who) => {
      const user = await customer();
      const first = await orderWithProof(app, user, shop);
      const second = await orderWithProof(app, await customer(), shop, {
        orderOverrides: { eventDate: '2026-12-13' },
      });

      await approvePayment(app, who(), first.paymentId).expect(200);
      await rejectPayment(app, who(), second.paymentId).expect(200);
    });

    it.each(['approve', 'reject'])(
      'a customer may not %s, not even their own proof',
      async (action) => {
        const user = await customer();
        const { paymentId } = await orderWithProof(app, user, shop);

        const response = await request(app.getHttpServer())
          .post(`${API}/staff/payments/${paymentId}/${action}`)
          .set('Authorization', bearer(accessTokenFor(app, user)))
          .send({ reason: 'sendiri' })
          .expect(403);

        expect(response.body.code).toBe('FORBIDDEN');
        expect((await paymentRow(paymentId)).status).toBe('pending');
      },
    );

    it.each(['approve', 'reject'])(
      'nobody who is not signed in may %s',
      async (action) => {
        const user = await customer();
        const { paymentId } = await orderWithProof(app, user, shop);

        await request(app.getHttpServer())
          .post(`${API}/staff/payments/${paymentId}/${action}`)
          .send({ reason: 'tanpa login' })
          .expect(401);
      },
    );

    it.each(['approve', 'reject'])(
      'a payment that does not exist: 404 on %s',
      async (action) => {
        const response = await request(app.getHttpServer())
          .post(
            `${API}/staff/payments/00000000-0000-4000-8000-000000000000/${action}`,
          )
          .set('Authorization', bearer(accessTokenFor(app, operator)))
          .send({ reason: 'tidak ada' })
          .expect(404);

        expect(response.body.code).toBe('PAYMENT_NOT_FOUND');
      },
    );

    it.each(['approve', 'reject'])(
      'an id that is not a UUID: 400 on %s',
      async (action) => {
        await request(app.getHttpServer())
          .post(`${API}/staff/payments/not-a-uuid/${action}`)
          .set('Authorization', bearer(accessTokenFor(app, operator)))
          .send({ reason: 'x' })
          .expect(400);
      },
    );
  });

  describe('approving a proof', () => {
    it('counts the payment, derives the status, and says so in the answer', async () => {
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop);

      const response = await approvePayment(app, operator, paymentId).expect(
        200,
      );

      expect(response.body).toMatchObject({
        id: paymentId,
        status: 'settled',
        amount: 500_000,
        reviewedAt: '2026-11-03T05:00:00.000Z',
        order: {
          id: orderId,
          status: 'partially_paid',
          total: 1_400_000,
          amountPaid: 500_000,
          dpRequired: 500_000,
          dateLocked: true,
          eventDate: '2026-12-12',
          city: 'Surabaya',
        },
      });
      expect(await paymentRow(paymentId)).toMatchObject({
        status: 'settled',
        reviewed_by: operator.id,
      });
      expect(await orderRow(orderId)).toEqual({
        status: 'partially_paid',
        amount_paid: 500_000,
        holds_date: true,
      });
    });

    it('the customer sees it on their order, and that the date is locked', async () => {
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop);
      await approvePayment(app, operator, paymentId).expect(200);

      const response = await getOrder(user, orderId).expect(200);

      expect(response.body.dateLocked).toBe(true);
      expect(response.body.status).toBe('partially_paid');
      expect(response.body.payment).toMatchObject({
        amountPaid: 500_000,
        balance: 900_000,
      });
      expect(response.body.payments).toEqual([
        expect.objectContaining({
          id: paymentId,
          status: 'settled',
          amount: 500_000,
        }),
      ]);
    });

    it('a payment of the whole price makes the order paid', async () => {
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop, {
        proof: { amount: 1_400_000 },
      });

      await approvePayment(app, operator, paymentId).expect(200);

      expect(await orderRow(orderId)).toEqual({
        status: 'paid',
        amount_paid: 1_400_000,
        holds_date: true,
      });
    });

    it('an order that costs less than the deposit locks its date when it is paid in full', async () => {
      const cheap = await createPackage(dataSource, shop.service, {
        code: 'mini',
        label: 'Mini',
        price: 300_000,
        durationHours: 1,
      });
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop, {
        orderOverrides: { packageCode: cheap.code },
        proof: { amount: 300_000 },
      });

      await approvePayment(app, operator, paymentId).expect(200);

      expect(await orderRow(orderId)).toEqual({
        status: 'paid',
        amount_paid: 300_000,
        holds_date: true,
      });
    });

    describe('the date locks at exactly the deposit', () => {
      it('one rupiah short does not lock; the rupiah that is missing does', async () => {
        const user = await customer();
        const order = await placeOrder(app, user, shop);
        const almost = await uploadProof(app, user, order.id, {
          amount: 499_999,
        }).expect(201);
        const rest = await uploadProof(app, user, order.id, {
          amount: 1,
        }).expect(201);

        await approvePayment(app, operator, almost.body.id).expect(200);
        expect(await orderRow(order.id)).toEqual({
          status: 'partially_paid',
          amount_paid: 499_999,
          holds_date: false,
        });
        expect(await dayState()).toBe('available');

        await approvePayment(app, operator, rest.body.id).expect(200);
        expect(await orderRow(order.id)).toEqual({
          status: 'partially_paid',
          amount_paid: 500_000,
          holds_date: true,
        });
        expect(await dayState()).toBe('full');
      });

      it('a payment of exactly the deposit locks it', async () => {
        const user = await customer();
        const { orderId, paymentId } = await orderWithProof(app, user, shop, {
          proof: { amount: 500_000 },
        });

        await approvePayment(app, operator, paymentId).expect(200);

        expect((await orderRow(orderId)).holds_date).toBe(true);
      });

      it('later payments add money and do not claim the day again', async () => {
        const user = await customer();
        const order = await placeOrder(app, user, shop);
        const first = await uploadProof(app, user, order.id, {
          amount: 500_000,
        }).expect(201);
        const second = await uploadProof(app, user, order.id, {
          amount: 900_000,
        }).expect(201);
        await approvePayment(app, operator, first.body.id).expect(200);
        // The city runs one event a day and this order is that one: a second claim would find the day full.

        await approvePayment(app, operator, second.body.id).expect(200);

        expect(await orderRow(order.id)).toEqual({
          status: 'paid',
          amount_paid: 1_400_000,
          holds_date: true,
        });
      });

      it('a rejected proof never counts', async () => {
        const user = await customer();
        const order = await placeOrder(app, user, shop);
        const bad = await uploadProof(app, user, order.id, {
          amount: 500_000,
        }).expect(201);
        const small = await uploadProof(app, user, order.id, {
          amount: 100_000,
        }).expect(201);
        await rejectPayment(app, operator, bad.body.id).expect(200);

        await approvePayment(app, operator, small.body.id).expect(200);

        expect(await orderRow(order.id)).toEqual({
          status: 'partially_paid',
          amount_paid: 100_000,
          holds_date: false,
        });
      });
    });

    describe('the calendar follows', () => {
      it('a city that runs one event a day: the day is taken at once', async () => {
        const { paymentId } = await orderWithProof(app, await customer(), shop);
        expect(await dayState()).toBe('available');

        await approvePayment(app, operator, paymentId).expect(200);

        expect(await dayState()).toBe('full');
      });

      it('a city that runs two: half, then full', async () => {
        await dataSource.query(
          `UPDATE locations SET daily_capacity = 2 WHERE id = $1`,
          [shop.city.id],
        );
        const a = await orderWithProof(app, await customer(), shop);
        const b = await orderWithProof(app, await customer(), shop);

        await approvePayment(app, operator, a.paymentId).expect(200);
        expect(await dayState()).toBe('half');

        await approvePayment(app, operator, b.paymentId).expect(200);
        expect(await dayState()).toBe('full');
      });

      it('a day with a capacity of its own takes that many', async () => {
        await createSlot(dataSource, shop.city, EVENT_DATE, {
          capacityOverride: 2,
        });
        const a = await orderWithProof(app, await customer(), shop);
        const b = await orderWithProof(app, await customer(), shop);
        const c = await orderWithProof(app, await customer(), shop);

        await approvePayment(app, operator, a.paymentId).expect(200);
        await approvePayment(app, operator, b.paymentId).expect(200);
        const third = await approvePayment(app, operator, c.paymentId).expect(
          409,
        );

        expect(third.body.code).toBe('DATE_TAKEN');
      });
    });

    describe('when the day cannot be locked, nothing changes at all', () => {
      /** Everything an approval touches, so a refused one can be shown to have left it all alone. */
      async function snapshot(orderId: string, paymentId: string) {
        return {
          order: await orderRow(orderId),
          payment: await paymentRow(paymentId),
          invoices: await invoiceCount(orderId),
          approvedEmails: (await emailsOf('payment-approved')).length,
          slots: await countRows(dataSource, 'availability_slots'),
        };
      }

      it('another order took the last place first: 409 DATE_TAKEN, and the loser keeps a pending payment', async () => {
        const first = await orderWithProof(app, await customer(), shop);
        const second = await orderWithProof(app, await customer(), shop);
        await approvePayment(app, operator, first.paymentId).expect(200);
        const before = await snapshot(second.orderId, second.paymentId);

        const response = await approvePayment(
          app,
          operator,
          second.paymentId,
        ).expect(409);

        expect(response.body.code).toBe('DATE_TAKEN');
        expect(await snapshot(second.orderId, second.paymentId)).toEqual(
          before,
        );
        expect(before.payment.status).toBe('pending');
        expect(before.order).toEqual({
          status: 'awaiting_payment',
          amount_paid: 0,
          holds_date: false,
        });
        expect(before.invoices).toBe(1); // only the opening invoice
      });

      it('the team closed the day after the order was placed: 409 DATE_CLOSED', async () => {
        const { orderId, paymentId } = await orderWithProof(
          app,
          await customer(),
          shop,
        );
        await createSlot(dataSource, shop.city, EVENT_DATE, {
          isBlocked: true,
          note: 'acara pribadi',
        });
        const before = await snapshot(orderId, paymentId);

        const response = await approvePayment(app, operator, paymentId).expect(
          409,
        );

        expect(response.body.code).toBe('DATE_CLOSED');
        expect(await snapshot(orderId, paymentId)).toEqual(before);
      });

      it('a payment below the deposit is fine on a full day: it takes no place, so it needs none', async () => {
        // Both orders are placed while the day is still free (a full day cannot be ordered).
        const first = await orderWithProof(app, await customer(), shop);
        const user = await customer();
        const second = await orderWithProof(app, user, shop, {
          proof: { amount: 100_000 },
        });
        await approvePayment(app, operator, first.paymentId).expect(200);

        await approvePayment(app, operator, second.paymentId).expect(200);

        expect(await orderRow(second.orderId)).toEqual({
          status: 'partially_paid',
          amount_paid: 100_000,
          holds_date: false,
        });
      });

      it('…but the payment that would reach the deposit is refused', async () => {
        const first = await orderWithProof(app, await customer(), shop);
        const user = await customer();
        const order = await placeOrder(app, user, shop);
        const small = await uploadProof(app, user, order.id, {
          amount: 100_000,
        }).expect(201);
        const rest = await uploadProof(app, user, order.id, {
          amount: 400_000,
        }).expect(201);
        await approvePayment(app, operator, first.paymentId).expect(200);
        await approvePayment(app, operator, small.body.id).expect(200);

        const response = await approvePayment(
          app,
          operator,
          rest.body.id,
        ).expect(409);

        expect(response.body.code).toBe('DATE_TAKEN');
        expect((await orderRow(order.id)).amount_paid).toBe(100_000);
      });

      it('staff may then reject the proof, with a reason, and the customer can choose another date', async () => {
        const first = await orderWithProof(app, await customer(), shop);
        const user = await customer();
        const second = await orderWithProof(app, user, shop);
        await approvePayment(app, operator, first.paymentId).expect(200);
        await approvePayment(app, operator, second.paymentId).expect(409);

        const response = await rejectPayment(app, operator, second.paymentId, {
          reason: 'Tanggal sudah terisi, silakan pilih tanggal lain.',
        }).expect(200);

        expect(response.body.status).toBe('rejected');
        expect((await orderRow(second.orderId)).holds_date).toBe(false);
      });
    });

    describe('what is refused before anything is touched', () => {
      it('a payment that was already approved: 409 PAYMENT_NOT_PENDING (a double click is harmless)', async () => {
        const { orderId, paymentId } = await orderWithProof(
          app,
          await customer(),
          shop,
        );
        await approvePayment(app, operator, paymentId).expect(200);

        const response = await approvePayment(app, operator, paymentId).expect(
          409,
        );

        expect(response.body.code).toBe('PAYMENT_NOT_PENDING');
        expect((await orderRow(orderId)).amount_paid).toBe(500_000); // counted once
        expect(await invoiceCount(orderId)).toBe(2);
      });

      it('a payment that was rejected cannot be approved afterwards', async () => {
        const { paymentId } = await orderWithProof(app, await customer(), shop);
        await rejectPayment(app, operator, paymentId).expect(200);

        const response = await approvePayment(app, operator, paymentId).expect(
          409,
        );

        expect(response.body.code).toBe('PAYMENT_NOT_PENDING');
      });

      it('more than is owed by now: 422 AMOUNT_EXCEEDS_BALANCE, with the balance, and the payment stays pending', async () => {
        const user = await customer();
        const order = await placeOrder(app, user, shop);
        const a = await uploadProof(app, user, order.id, {
          amount: 1_000_000,
        }).expect(201);
        const b = await uploadProof(app, user, order.id, {
          amount: 1_000_000,
        }).expect(201);
        await approvePayment(app, operator, a.body.id).expect(200);

        const response = await approvePayment(app, operator, b.body.id).expect(
          422,
        );

        expect(response.body).toMatchObject({
          code: 'AMOUNT_EXCEEDS_BALANCE',
          details: { balance: 400_000 },
        });
        expect((await paymentRow(b.body.id)).status).toBe('pending');
        expect((await orderRow(order.id)).amount_paid).toBe(1_000_000);
      });

      it('an order that is no longer payable: 409 ORDER_NOT_PAYABLE', async () => {
        const { orderId, paymentId } = await orderWithProof(
          app,
          await customer(),
          shop,
        );
        await dataSource.query(
          `UPDATE orders SET status = 'expired' WHERE id = $1`,
          [orderId],
        );

        const response = await approvePayment(app, operator, paymentId).expect(
          409,
        );

        expect(response.body.code).toBe('ORDER_NOT_PAYABLE');
        expect((await paymentRow(paymentId)).status).toBe('pending');
      });
    });
  });

  describe('the invoice of a payment', () => {
    it('approving issues /02, which says what was paid and what is left', async () => {
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop, {
        orderOverrides: { paymentChoice: 'dp' },
      });
      clock.advanceMs(60_000);

      await approvePayment(app, operator, paymentId).expect(200);

      const [invoice] = await dataSource.query(
        `SELECT seq, number, payment_id, snapshot FROM invoices WHERE order_id = $1 AND seq = 2`,
        [orderId],
      );
      expect(invoice).toMatchObject({
        seq: 2,
        number: 'FM/2026/0001/02',
        payment_id: paymentId,
      });
      expect(invoice.snapshot).toMatchObject({
        number: 'FM/2026/0001/02',
        orderCode: 'FM-2026-0001',
        issuedAt: '2026-11-03T05:01:00.000Z',
        total: 1_400_000,
        payment: {
          choice: 'dp',
          dpRequired: 500_000,
          amountDueNow: 900_000,
          balanceDueBy: '2026-12-09',
        },
        settlement: {
          payment: {
            amount: 500_000,
            method: 'bank_transfer',
            paidOn: '2026-11-03',
          },
          payments: [
            { amount: 500_000, method: 'bank_transfer', paidOn: '2026-11-03' },
          ],
          totalPaid: 500_000,
          balance: 900_000,
          paidInFull: false,
        },
      });
      expect(invoice.snapshot.items).toHaveLength(1);
    });

    it('the payment that clears the balance carries the LUNAS mark, and the list of everything paid', async () => {
      const user = await customer();
      const order = await placeOrder(app, user, shop);
      const first = await uploadProof(app, user, order.id, {
        amount: 500_000,
      }).expect(201);
      const second = await uploadProof(app, user, order.id, {
        amount: 900_000,
        paidOn: '2026-11-03',
      }).expect(201);
      await approvePayment(app, operator, first.body.id).expect(200);
      clock.advanceMs(1000);
      await approvePayment(app, operator, second.body.id).expect(200);

      const response = await request(app.getHttpServer())
        .get(`${API}/orders/${order.id}/invoices`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);

      expect(response.body.map((i: { number: string }) => i.number)).toEqual([
        'FM/2026/0001/01',
        'FM/2026/0001/02',
        'FM/2026/0001/03',
      ]);
      expect(
        response.body.map((i: { paidInFull: boolean }) => i.paidInFull),
      ).toEqual([false, false, true]);
      expect(response.body[0].paymentId).toBeNull();
      expect(response.body[2].paymentId).toBe(second.body.id);

      const last = await request(app.getHttpServer())
        .get(`${API}/invoices/${response.body[2].id}`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);
      expect(last.body.snapshot.settlement).toMatchObject({
        totalPaid: 1_400_000,
        balance: 0,
        paidInFull: true,
        payments: [{ amount: 500_000 }, { amount: 900_000 }],
      });
    });

    it('a rejected proof gets no invoice, and the opening bill is never touched', async () => {
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop);
      const [before] = await dataSource.query(
        `SELECT snapshot FROM invoices WHERE order_id = $1`,
        [orderId],
      );

      await rejectPayment(app, operator, paymentId).expect(200);

      expect(await invoiceCount(orderId)).toBe(1);
      const [after] = await dataSource.query(
        `SELECT snapshot FROM invoices WHERE order_id = $1`,
        [orderId],
      );
      expect(after.snapshot).toEqual(before.snapshot);
    });

    it('is the order’s own: another customer cannot read it', async () => {
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop);
      await approvePayment(app, operator, paymentId).expect(200);
      const [{ id }] = await dataSource.query(
        `SELECT id FROM invoices WHERE order_id = $1 AND seq = 2`,
        [orderId],
      );

      await request(app.getHttpServer())
        .get(`${API}/invoices/${id}`)
        .set('Authorization', bearer(accessTokenFor(app, await customer())))
        .expect(403);
    });
  });

  describe('rejecting a proof', () => {
    it('marks it rejected with the reason, and changes nothing on the order', async () => {
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop);

      const response = await rejectPayment(app, operator, paymentId, {
        reason: 'Jumlah di bukti tidak sama.',
      }).expect(200);

      expect(response.body).toMatchObject({
        status: 'rejected',
        rejectReason: 'Jumlah di bukti tidak sama.',
        reviewedAt: '2026-11-03T05:00:00.000Z',
      });
      expect(await paymentRow(paymentId)).toMatchObject({
        status: 'rejected',
        reviewed_by: operator.id,
      });
      expect(await orderRow(orderId)).toEqual({
        status: 'awaiting_payment',
        amount_paid: 0,
        holds_date: false,
      });
    });

    it('the customer reads the reason on their order, and may send another proof', async () => {
      const user = await customer();
      const { orderId, paymentId } = await orderWithProof(app, user, shop);
      await rejectPayment(app, operator, paymentId, {
        reason: 'Foto buram.',
      }).expect(200);

      const order = await getOrder(user, orderId).expect(200);
      expect(order.body.payments[0]).toMatchObject({
        status: 'rejected',
        rejectReason: 'Foto buram.',
      });

      await uploadProof(app, user, orderId).expect(201);
    });

    it.each([
      ['missing', {}],
      ['empty', { reason: '' }],
      ['only spaces', { reason: '   ' }],
      ['two characters', { reason: 'ok' }],
      ['null', { reason: null }],
      ['not text', { reason: 12345 }],
      ['301 characters', { reason: 'x'.repeat(301) }],
    ])('a reason that is %s is refused', async (_name, body) => {
      const { paymentId } = await orderWithProof(app, await customer(), shop);

      const response = await rejectPayment(
        app,
        operator,
        paymentId,
        body,
      ).expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'reason' })]),
      );
      expect((await paymentRow(paymentId)).status).toBe('pending');
    });

    it('a reason of 300 characters is fine, and stray whitespace is cleaned', async () => {
      const { paymentId } = await orderWithProof(app, await customer(), shop);

      const response = await rejectPayment(app, operator, paymentId, {
        reason: `  ${'x'.repeat(300)}  `,
      }).expect(200);

      expect(response.body.rejectReason).toHaveLength(300);
    });

    it('a client cannot slip in a status of its own', async () => {
      const { paymentId } = await orderWithProof(app, await customer(), shop);

      const response = await rejectPayment(app, operator, paymentId, {
        reason: 'ditolak',
        status: 'settled',
      }).expect(400);

      expect(response.body.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'status', code: 'UNKNOWN_FIELD' }),
        ]),
      );
    });

    it('twice: 409 PAYMENT_NOT_PENDING', async () => {
      const { paymentId } = await orderWithProof(app, await customer(), shop);
      await rejectPayment(app, operator, paymentId).expect(200);

      const response = await rejectPayment(app, operator, paymentId).expect(
        409,
      );

      expect(response.body.code).toBe('PAYMENT_NOT_PENDING');
    });

    it('a payment that was accepted cannot be rejected afterwards', async () => {
      const { orderId, paymentId } = await orderWithProof(
        app,
        await customer(),
        shop,
      );
      await approvePayment(app, operator, paymentId).expect(200);

      await rejectPayment(app, operator, paymentId).expect(409);

      expect((await orderRow(orderId)).amount_paid).toBe(500_000);
    });
  });

  describe('recording a payment staff received themselves', () => {
    it('is settled at once, locks the day, and issues the invoice: the same routine as an approval', async () => {
      const user = await customer();
      const order = await placeOrder(app, user, shop);

      const response = await recordPayment(app, operator, order.id, {
        amount: 500_000,
        method: 'cash',
      }).expect(201);

      expect(response.body).toMatchObject({
        status: 'settled',
        method: 'cash',
        amount: 500_000,
        hasProof: false,
        reviewedAt: '2026-11-03T05:00:00.000Z',
        order: {
          status: 'partially_paid',
          amountPaid: 500_000,
          dateLocked: true,
        },
      });
      expect(await paymentRow(response.body.id)).toMatchObject({
        status: 'settled',
        reviewed_by: operator.id,
      });
      expect(await orderRow(order.id)).toEqual({
        status: 'partially_paid',
        amount_paid: 500_000,
        holds_date: true,
      });
      expect(await invoiceCount(order.id)).toBe(2);
      expect(await dayState()).toBe('full');
    });

    it('is a bank transfer unless said otherwise, and a proof file may be attached', async () => {
      const order = await placeOrder(app, await customer(), shop);

      const response = await recordPayment(
        app,
        admin,
        order.id,
        { amount: 500_000 },
        {
          buffer: pdfFile(),
          filename: 'mutasi.pdf',
          contentType: 'application/pdf',
        },
      ).expect(201);

      expect(response.body).toMatchObject({
        method: 'bank_transfer',
        hasProof: true,
      });
      expect(await storedFiles()).toHaveLength(1);
    });

    it('queues the "payment approved" email for the customer', async () => {
      const user = await customer({ email: 'budi@example.com' });
      const order = await placeOrder(app, user, shop);

      const response = await recordPayment(app, operator, order.id, {
        amount: 500_000,
      }).expect(201);

      const [email] = await emailsOf('payment-approved');
      expect(email).toMatchObject({
        to_email: 'budi@example.com',
        dedupe_key: `payment-approved:${response.body.id}`,
      });
    });

    it.each([
      ['a method that does not exist', { method: 'bitcoin' }],
      ['an amount of zero', { amount: 0 }],
      ['a payment day that is not a date', { paidOn: '2026-13-01' }],
      ['a status of its own', { status: 'settled' }],
    ])('refuses %s', async (_name, fields) => {
      const order = await placeOrder(app, await customer(), shop);

      await recordPayment(app, operator, order.id, fields).expect(400);

      expect(await countRows(dataSource, 'payments')).toBe(0);
    });

    it('refuses more than is owed: 422', async () => {
      const order = await placeOrder(app, await customer(), shop);

      const response = await recordPayment(app, operator, order.id, {
        amount: order.total + 1,
      }).expect(422);

      expect(response.body.code).toBe('AMOUNT_EXCEEDS_BALANCE');
    });

    it('refuses an order that cannot be paid: 409', async () => {
      const order = await placeOrder(app, await customer(), shop);
      await dataSource.query(
        `UPDATE orders SET status = 'expired' WHERE id = $1`,
        [order.id],
      );

      const response = await recordPayment(app, operator, order.id, {
        amount: 500_000,
      }).expect(409);

      expect(response.body.code).toBe('ORDER_NOT_PAYABLE');
    });

    it('an order that does not exist: 404', async () => {
      await recordPayment(
        app,
        operator,
        '00000000-0000-4000-8000-000000000000',
      ).expect(404);
    });

    it('a customer may not, not even on their own order', async () => {
      const user = await customer();
      const order = await placeOrder(app, user, shop);

      await recordPayment(app, user, order.id).expect(403);

      expect(await countRows(dataSource, 'payments')).toBe(0);
    });

    it('when the day is taken it fails whole: no payment, no invoice, no email and no file on disk', async () => {
      const first = await orderWithProof(app, await customer(), shop);
      const order = await placeOrder(app, await customer(), shop);
      await approvePayment(app, operator, first.paymentId).expect(200);
      const before = {
        payments: await countRows(dataSource, 'payments'),
        invoices: await countRows(dataSource, 'invoices'),
        outbox: await countRows(dataSource, 'email_outbox'),
        files: await countRows(dataSource, 'files'),
        onDisk: (await storedFiles()).length,
      };

      const response = await recordPayment(
        app,
        operator,
        order.id,
        { amount: 500_000 },
        {
          buffer: pdfFile(),
          filename: 'mutasi.pdf',
          contentType: 'application/pdf',
        },
      ).expect(409);

      expect(response.body.code).toBe('DATE_TAKEN');
      expect({
        payments: await countRows(dataSource, 'payments'),
        invoices: await countRows(dataSource, 'invoices'),
        outbox: await countRows(dataSource, 'email_outbox'),
        files: await countRows(dataSource, 'files'),
        onDisk: (await storedFiles()).length,
      }).toEqual(before);
    });
  });

  describe('the emails', () => {
    /** Sends everything in the outbox and returns what the customer would read. */
    async function sentTo(address: string) {
      await app.get(OutboxService).processDue();
      return mail.sent.filter((message) => message.to === address);
    }

    it('approval: the amount, that the date is locked, and what is left to pay', async () => {
      const user = await customer({ email: 'budi@example.com' });
      const { paymentId, orderId } = await orderWithProof(app, user, shop, {
        orderOverrides: { paymentChoice: 'dp' },
      });
      await approvePayment(app, operator, paymentId).expect(200);

      const messages = await sentTo('budi@example.com');
      const approved = messages.find((m) =>
        m.subject.startsWith('Pembayaranmu'),
      );

      expect(approved?.subject).toBe(
        'Pembayaranmu untuk FM-2026-0001 sudah kami terima',
      );
      expect(approved?.text).toMatch(/Rp\s500\.000/);
      expect(approved?.text).toContain('TANGGAL ACARAMU SUDAH TERKUNCI');
      expect(approved?.text).toMatch(/Sisa: Rp\s900\.000/);
      expect(approved?.text).toContain(
        'Sisa pembayaran paling lambat Rabu, 9 Desember 2026',
      );
      expect(approved?.text).toContain(`/pesanan/${orderId}`);
      expect(approved?.text).toContain('FM/2026/0001/02');
      expect(approved?.html).toContain('Tanggal acaramu sudah terkunci.');
    });

    it('a payment below the deposit says the date is not locked yet', async () => {
      const user = await customer({ email: 'budi@example.com' });
      const { paymentId } = await orderWithProof(app, user, shop, {
        proof: { amount: 200_000 },
      });
      await approvePayment(app, operator, paymentId).expect(200);

      const approved = (await sentTo('budi@example.com')).find((m) =>
        m.subject.startsWith('Pembayaranmu'),
      );

      expect(approved?.text).toContain('Tanggal acaramu belum terkunci');
      expect(approved?.text).not.toContain('TANGGAL ACARAMU SUDAH TERKUNCI');
    });

    it('the last payment says the order is LUNAS', async () => {
      const user = await customer({ email: 'budi@example.com' });
      const { paymentId } = await orderWithProof(app, user, shop, {
        proof: { amount: 1_400_000 },
      });
      await approvePayment(app, operator, paymentId).expect(200);

      const approved = (await sentTo('budi@example.com')).find((m) =>
        m.subject.startsWith('Pembayaranmu'),
      );

      expect(approved?.text).toContain('PESANANMU SUDAH LUNAS');
      expect(approved?.text).toMatch(/Sisa: Rp\s0/);
      expect(approved?.html).toContain('LUNAS');
    });

    it('rejection: the reason, and where to upload another proof', async () => {
      const user = await customer({ email: 'budi@example.com' });
      const { paymentId, orderId } = await orderWithProof(app, user, shop, {
        proof: { amount: 750_000 },
      });
      await rejectPayment(app, operator, paymentId, {
        reason: 'Nama pengirim tidak cocok.',
      }).expect(200);

      const rejected = (await sentTo('budi@example.com')).find((m) =>
        m.subject.includes('belum bisa kami terima'),
      );

      expect(rejected?.subject).toBe(
        'Bukti pembayaranmu untuk FM-2026-0001 belum bisa kami terima',
      );
      expect(rejected?.text).toContain('Nama pengirim tidak cocok.');
      expect(rejected?.text).toMatch(/Rp\s750\.000/);
      expect(rejected?.text).toContain(`/pesanan/${orderId}`);
    });

    it('words typed by a person are shown as text in the HTML, not run', async () => {
      const user = await customer({ email: 'budi@example.com' });
      const { paymentId } = await orderWithProof(app, user, shop, {
        orderOverrides: { customerName: '<script>alert(1)</script>' },
      });
      await rejectPayment(app, operator, paymentId, {
        reason: '<b>Salah</b> & buram',
      }).expect(200);

      const rejected = (await sentTo('budi@example.com')).find((m) =>
        m.subject.includes('belum bisa kami terima'),
      );

      expect(rejected?.html).toContain('&lt;script&gt;');
      expect(rejected?.html).toContain('&lt;b&gt;Salah&lt;/b&gt; &amp; buram');
      expect(rejected?.html).not.toContain('<script>');
      expect(rejected?.text).toContain('<b>Salah</b> & buram'); // the text version is not HTML
    });

    it('each decision is emailed once, however often it is repeated', async () => {
      const { paymentId } = await orderWithProof(app, await customer(), shop);
      await approvePayment(app, operator, paymentId).expect(200);
      await approvePayment(app, operator, paymentId).expect(409);

      expect(await emailsOf('payment-approved')).toHaveLength(1);
    });

    it('an approval the date refuses sends nothing', async () => {
      const first = await orderWithProof(app, await customer(), shop);
      const second = await orderWithProof(app, await customer(), shop);
      await approvePayment(app, operator, first.paymentId).expect(200);

      await approvePayment(app, operator, second.paymentId).expect(409);

      expect(await emailsOf('payment-approved')).toHaveLength(1); // the first one's only
    });
  });

  describe('the verification queue', () => {
    const queue = (viewer: Pick<User, 'id' | 'role'>, query = '') =>
      request(app.getHttpServer())
        .get(`${API}/staff/payments${query}`)
        .set('Authorization', bearer(accessTokenFor(app, viewer)));

    /** Three customers, each with one waiting proof, a minute apart. */
    async function threeProofs() {
      const made: { orderId: string; paymentId: string }[] = [];
      for (const [name, date, amount] of [
        ['Andi Pratama', '2026-12-10', 300_000],
        ['Budi Santoso', '2026-12-11', 500_000],
        ['Citra Lestari', '2026-12-12', 700_000],
      ] as const) {
        const user = await customer();
        made.push(
          await orderWithProof(app, user, shop, {
            orderOverrides: { customerName: name, eventDate: date },
            proof: { amount },
          }),
        );
        clock.advanceMs(60_000);
      }
      return made;
    }

    it('lists what is waiting, oldest first, with the order each is for', async () => {
      const [a, b, c] = await threeProofs();

      const response = await queue(operator).expect(200);

      expect(response.body.data.map((p: { id: string }) => p.id)).toEqual([
        a.paymentId,
        b.paymentId,
        c.paymentId,
      ]);
      expect(response.body.meta).toMatchObject({ total: 3, page: 1 });
      expect(response.body.data[0]).toMatchObject({
        status: 'pending',
        amount: 300_000,
        hasProof: true,
        order: {
          code: 'FM-2026-0001',
          customerName: 'Andi Pratama',
          city: 'Surabaya',
          eventDate: '2026-12-10',
          total: 1_400_000,
          amountPaid: 0,
          dateLocked: false,
        },
      });
    });

    it('the newest first, if asked', async () => {
      const [a, , c] = await threeProofs();

      const response = await queue(operator, '?sort=newest').expect(200);

      const ids = response.body.data.map((p: { id: string }) => p.id);
      expect(ids[0]).toBe(c.paymentId);
      expect(ids[2]).toBe(a.paymentId);
    });

    it('a decided payment leaves the queue, and shows under its own status', async () => {
      const [a, b] = await threeProofs();
      await approvePayment(app, operator, a.paymentId).expect(200);
      await rejectPayment(app, operator, b.paymentId).expect(200);

      const waiting = await queue(operator).expect(200);
      const settled = await queue(operator, '?status=settled').expect(200);
      const rejected = await queue(operator, '?status=rejected').expect(200);

      expect(waiting.body.meta.total).toBe(1);
      expect(settled.body.data.map((p: { id: string }) => p.id)).toEqual([
        a.paymentId,
      ]);
      expect(rejected.body.data.map((p: { id: string }) => p.id)).toEqual([
        b.paymentId,
      ]);
    });

    it('finds payments by part of the order code or of the customer’s name, every word', async () => {
      await threeProofs();

      const byName = await queue(operator, '?q=santoso').expect(200);
      const byCode = await queue(operator, '?q=0003').expect(200);
      const both = await queue(operator, '?q=citra%20lestari').expect(200);
      const nobody = await queue(operator, '?q=budi%20citra').expect(200);

      expect(
        byName.body.data.map(
          (p: { order: { customerName: string } }) => p.order.customerName,
        ),
      ).toEqual(['Budi Santoso']);
      expect(
        byCode.body.data.map(
          (p: { order: { customerName: string } }) => p.order.customerName,
        ),
      ).toEqual(['Citra Lestari']);
      expect(both.body.meta.total).toBe(1);
      expect(nobody.body.meta.total).toBe(0);
    });

    it('treats % and _ in a search as plain characters, and SQL as plain text', async () => {
      await threeProofs();

      for (const q of ['%25', '_', "'%3B%20DROP%20TABLE%20payments%3B--"]) {
        const response = await queue(operator, `?q=${q}`).expect(200);
        expect(response.body.meta.total).toBe(0);
      }
      expect(await countRows(dataSource, 'payments')).toBe(3);
    });

    it('filters by the day the money was sent', async () => {
      const user = await customer();
      const first = await placeOrder(app, user, shop);
      await uploadProof(app, user, first.id, {
        paidOn: '2026-11-03',
        amount: 100_000,
      }).expect(201);
      clock.advanceMs(2 * 24 * 60 * 60 * 1000);
      await uploadProof(app, user, first.id, {
        paidOn: '2026-11-05',
        amount: 200_000,
      }).expect(201);

      const from = await queue(operator, '?from=2026-11-04').expect(200);
      const to = await queue(operator, '?to=2026-11-04').expect(200);
      const range = await queue(
        operator,
        '?from=2026-11-03&to=2026-11-03',
      ).expect(200);

      expect(from.body.data.map((p: { amount: number }) => p.amount)).toEqual([
        200_000,
      ]);
      expect(to.body.data.map((p: { amount: number }) => p.amount)).toEqual([
        100_000,
      ]);
      expect(range.body.meta.total).toBe(1);
    });

    it('pages without repeating or skipping, even when every proof arrived in the same instant', async () => {
      for (let i = 0; i < 5; i++) {
        await orderWithProof(app, await customer(), shop, {
          orderOverrides: { eventDate: `2026-12-${10 + i}` },
        });
      }

      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const response = await queue(operator, `?limit=2&page=${page}`).expect(
          200,
        );
        seen.push(...response.body.data.map((p: { id: string }) => p.id));
        expect(response.body.meta).toMatchObject({
          total: 5,
          totalPages: 3,
          limit: 2,
        });
      }

      expect(new Set(seen).size).toBe(5);
    });

    it.each([
      ['a status that does not exist', '?status=lost'],
      ['a start after the end', '?from=2026-12-02&to=2026-12-01'],
      ['a date that is not one', '?from=kemarin'],
      ['a sort that does not exist', '?sort=random'],
      ['a page of zero', '?page=0'],
      ['more than 100 to a page', '?limit=101'],
      ['a search that is too long', `?q=${'a'.repeat(61)}`],
    ])('refuses %s: 400', async (_name, query) => {
      await queue(operator, query).expect(400);
    });

    it('is for staff: a customer gets 403, a stranger 401', async () => {
      await queue(await customer()).expect(403);
      await request(app.getHttpServer())
        .get(`${API}/staff/payments`)
        .expect(401);
    });
  });
});
