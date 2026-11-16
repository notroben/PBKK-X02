import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { OrderStatus } from '../src/orders/order.entity';
import { UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createOrder, createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import { createShop, NOON_3_NOV, orderBody, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

describe('Cancelling an order (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;
  let shop: Shop;

  const authorise = (user: Parameters<typeof accessTokenFor>[1]) =>
    bearer(accessTokenFor(app, user));

  const cancel = (
    user: Parameters<typeof accessTokenFor>[1],
    orderId: string,
    body?: Record<string, unknown>,
  ) =>
    request(app.getHttpServer())
      .post(`${API}/orders/${orderId}/cancel`)
      .set('Authorization', authorise(user))
      .send(body ?? {});

  async function placeOrder(user: Parameters<typeof accessTokenFor>[1]) {
    const response = await request(app.getHttpServer())
      .post(`${API}/orders`)
      .set('Authorization', authorise(user))
      .send(orderBody(shop))
      .expect(201);
    return response.body as { id: string };
  }

  const statusOf = async (orderId: string) =>
    (
      await dataSource.query<
        {
          status: string;
          cancelled_at: Date | null;
          cancel_reason: string | null;
        }[]
      >(
        `SELECT status, cancelled_at, cancel_reason FROM orders WHERE id = $1`,
        [orderId],
      )
    )[0];

  beforeAll(async () => {
    ({ app, dataSource, clock, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
    shop = await createShop(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('a customer cancels their own order while nothing has been paid', async () => {
    const { user } = await createUser(dataSource);
    const order = await placeOrder(user);
    clock.set('2026-11-03T08:00:00Z');

    const response = await cancel(user, order.id, {
      reason: 'Acaranya batal',
    }).expect(200);

    expect(response.body).toMatchObject({
      id: order.id,
      status: 'cancelled',
      cancelledAt: '2026-11-03T08:00:00.000Z',
      cancelReason: 'Acaranya batal',
      dateLocked: false,
    });
  });

  it('a reason is not needed', async () => {
    const { user } = await createUser(dataSource);
    const order = await placeOrder(user);

    const response = await cancel(user, order.id).expect(200);

    expect(response.body).toMatchObject({
      status: 'cancelled',
      cancelReason: null,
    });
  });

  it('a reason with nothing but spaces is no reason', async () => {
    const { user } = await createUser(dataSource);
    const order = await placeOrder(user);

    const response = await cancel(user, order.id, { reason: '   ' }).expect(
      200,
    );

    expect(response.body.cancelReason).toBeNull();
  });

  it('the cancelled order is still there to be read, with its invoice', async () => {
    const { user } = await createUser(dataSource);
    const order = await placeOrder(user);
    await cancel(user, order.id).expect(200);

    const response = await request(app.getHttpServer())
      .get(`${API}/orders/${order.id}`)
      .set('Authorization', authorise(user))
      .expect(200);

    expect(response.body.status).toBe('cancelled');
    expect(response.body.invoices).toHaveLength(1);
  });

  it('and the day is free again for the same customer to order', async () => {
    const { user } = await createUser(dataSource);
    const order = await placeOrder(user);
    await cancel(user, order.id).expect(200);

    await request(app.getHttpServer())
      .post(`${API}/orders`)
      .set('Authorization', authorise(user))
      .send(orderBody(shop))
      .expect(201);
  });

  describe('what is refused', () => {
    it('someone else’s order: 403, and it is not cancelled', async () => {
      const { user } = await createUser(dataSource);
      const { user: stranger } = await createUser(dataSource);
      const order = await placeOrder(user);

      const response = await cancel(stranger, order.id).expect(403);

      expect(response.body.code).toBe('FORBIDDEN');
      await expect(statusOf(order.id)).resolves.toMatchObject({
        status: 'awaiting_payment',
        cancelled_at: null,
      });
    });

    it.each([UserRole.Operator, UserRole.Admin])(
      'an %s: staff cancel through their own route',
      async (role) => {
        const { user } = await createUser(dataSource);
        const { user: staff } = await createUser(dataSource, { role });
        const order = await placeOrder(user);

        await cancel(staff, order.id).expect(403);

        await expect(statusOf(order.id)).resolves.toMatchObject({
          status: 'awaiting_payment',
        });
      },
    );

    it('someone who is not signed in', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      await request(app.getHttpServer())
        .post(`${API}/orders/${order.id}/cancel`)
        .expect(401);
    });

    it('an order that does not exist: 404', async () => {
      const { user } = await createUser(dataSource);

      const response = await cancel(
        user,
        '00000000-0000-4000-8000-000000000000',
      ).expect(404);

      expect(response.body.code).toBe('ORDER_NOT_FOUND');
    });

    it('an id that is not an id: 400', async () => {
      const { user } = await createUser(dataSource);

      await cancel(user, 'not-an-id').expect(400);
    });

    it('an order that is already cancelled: 409, and the first cancellation stands', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);
      await cancel(user, order.id, { reason: 'Pertama' }).expect(200);
      const first = await statusOf(order.id);

      const response = await cancel(user, order.id, {
        reason: 'Kedua',
      }).expect(409);

      expect(response.body.code).toBe('ORDER_NOT_CANCELLABLE');
      await expect(statusOf(order.id)).resolves.toEqual(first);
    });

    it.each([
      [OrderStatus.PartiallyPaid, 500_000],
      [OrderStatus.Paid, 1_400_000],
    ])(
      'an order that is %s: 409 once money has been paid',
      async (status, paid) => {
        const { user } = await createUser(dataSource);
        const order = await createOrder(dataSource, user, shop.city, {
          status,
          amountPaid: paid,
        });

        const response = await cancel(user, order.id).expect(409);

        expect(response.body.code).toBe('ORDER_NOT_CANCELLABLE');
        await expect(statusOf(order.id)).resolves.toMatchObject({ status });
      },
    );

    it('an order that has expired: 409', async () => {
      const { user } = await createUser(dataSource);
      const order = await createOrder(dataSource, user, shop.city, {
        status: OrderStatus.Expired,
      });

      await cancel(user, order.id).expect(409);
    });

    it('an order with money on it even if its status was left behind', async () => {
      // The money decides, not only the label (design §5.3): "nothing paid" means amount_paid = 0.
      const { user } = await createUser(dataSource);
      const order = await createOrder(dataSource, user, shop.city, {
        status: OrderStatus.AwaitingPayment,
        amountPaid: 100_000,
      });

      await cancel(user, order.id).expect(409);
    });

    it('a reason that is too long: 400', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      await cancel(user, order.id, { reason: 'x'.repeat(201) }).expect(400);

      await expect(statusOf(order.id)).resolves.toMatchObject({
        status: 'awaiting_payment',
      });
    });

    it.each([
      ['a status', { status: 'paid' }],
      ['a reason that is null', { reason: null }],
    ])('%s in the body: 400', async (_name, body) => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      await cancel(user, order.id, body).expect(400);

      await expect(statusOf(order.id)).resolves.toMatchObject({
        status: 'awaiting_payment',
      });
    });
  });

  describe('two things at once', () => {
    it('cancelling twice together: one cancels, the other is told it is too late', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      const results = await Promise.all([
        cancel(user, order.id),
        cancel(user, order.id),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    });

    it('a payment that lands first wins: the cancel waits for the order row, then sees the money and refuses', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      // A second connection plays "a payment being accepted": it holds the order's row...
      const other = dataSource.createQueryRunner();
      await other.connect();
      await other.startTransaction();
      await other.query(`SELECT id FROM orders WHERE id = $1 FOR UPDATE`, [
        order.id,
      ]);

      // ...the cancel arrives and must wait behind it...
      let answered = false;
      const pending = cancel(user, order.id).then((response) => {
        answered = true;
        return response;
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(answered).toBe(false);

      // ...the payment commits...
      await other.query(
        `UPDATE orders SET status = 'partially_paid', amount_paid = 500000 WHERE id = $1`,
        [order.id],
      );
      await other.commitTransaction();
      await other.release();

      // ...and the cancel, now looking at the paid order, is refused. Without the lock it would
      // have read the unpaid order first and cancelled an order with money on it.
      const response = await pending;
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('ORDER_NOT_CANCELLABLE');
      await expect(statusOf(order.id)).resolves.toMatchObject({
        status: 'partially_paid',
        cancelled_at: null,
      });
    });
  });
});
