import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { Addon } from '../src/catalogue/entities/addon.entity';
import { ServicePackage } from '../src/catalogue/entities/service-package.entity';
import { Location } from '../src/locations/location.entity';
import { UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import {
  createShop,
  EVENT_DATE,
  NOON_3_NOV,
  orderBody,
  type Shop,
} from './helpers/shop';
import { createTestApp } from './helpers/test-app';

describe('Invoices (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;
  let shop: Shop;

  const authorise = (user: Parameters<typeof accessTokenFor>[1]) =>
    bearer(accessTokenFor(app, user));

  const get = (path: string, user?: Parameters<typeof accessTokenFor>[1]) => {
    const call = request(app.getHttpServer()).get(`${API}${path}`);
    return user ? call.set('Authorization', authorise(user)) : call;
  };

  async function placeOrder(
    user: Parameters<typeof accessTokenFor>[1],
    overrides: Record<string, unknown> = {},
  ) {
    const response = await request(app.getHttpServer())
      .post(`${API}/orders`)
      .set('Authorization', authorise(user))
      .send(orderBody(shop, overrides))
      .expect(201);
    return response.body as { id: string; invoices: { id: string }[] };
  }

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

  describe('the opening invoice', () => {
    it('is issued with the order, numbered /01, and listed for it', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      const response = await get(`/orders/${order.id}/invoices`, user).expect(
        200,
      );

      expect(response.body).toEqual([
        {
          id: order.invoices[0].id,
          seq: 1,
          number: 'FM/2026/0001/01',
          issuedAt: '2026-11-03T05:00:00.000Z',
          paymentId: null,
          status: 'issued',
          paidInFull: false,
        },
      ]);
    });

    it('says everything the customer needs to pay, and nothing that is only the server’s', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user, {
        addons: [{ code: 'extra-hour', qty: 1 }],
        paymentChoice: 'dp',
        billingName: 'PT Contoh Abadi',
        billingAddress: 'Jl. Kantor No. 9, Surabaya',
      });

      const response = await get(
        `/invoices/${order.invoices[0].id}`,
        user,
      ).expect(200);

      expect(response.body).toEqual({
        id: order.invoices[0].id,
        seq: 1,
        number: 'FM/2026/0001/01',
        issuedAt: '2026-11-03T05:00:00.000Z',
        paymentId: null,
        status: 'issued',
        paidInFull: false,
        orderId: order.id,
        orderCode: 'FM-2026-0001',
        snapshot: {
          number: 'FM/2026/0001/01',
          orderCode: 'FM-2026-0001',
          issuedAt: '2026-11-03T05:00:00.000Z',
          company: {
            name: 'FotoMpel',
            address: 'Jl. Contoh No. 1, Surabaya',
            bankName: 'Bank Contoh',
            bankAccount: '0000 0000 00',
            bankHolder: 'FotoMpel (contoh)',
          },
          customer: {
            name: 'Budi Santoso',
            whatsapp: '6281234567890',
            billingName: 'PT Contoh Abadi',
            billingAddress: 'Jl. Kantor No. 9, Surabaya',
          },
          event: {
            date: EVENT_DATE,
            startTime: '19:00',
            city: 'Surabaya',
            address: 'Gedung Serbaguna, Jl. Contoh No. 5, Surabaya',
          },
          items: [
            {
              kind: 'package',
              label: 'Basic 2 Jam',
              qty: 1,
              unitPrice: 1_400_000,
              lineTotal: 1_400_000,
            },
            {
              kind: 'addon',
              label: 'Tambah durasi',
              qty: 1,
              unitPrice: 350_000,
              lineTotal: 350_000,
            },
          ],
          total: 1_750_000,
          payment: {
            choice: 'dp',
            dpRequired: 500_000,
            amountDueNow: 500_000,
            balanceDueBy: '2026-12-09',
            expiresAt: '2026-11-05T05:00:00.000Z',
          },
        },
      });
    });

    it('a customer who pays in full is asked for the whole price', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      const response = await get(
        `/invoices/${order.invoices[0].id}`,
        user,
      ).expect(200);

      expect(response.body.snapshot.payment).toMatchObject({
        choice: 'full',
        amountDueNow: 1_400_000,
        balanceDueBy: null,
      });
    });

    it('each order has its own number, one after the other', async () => {
      const { user } = await createUser(dataSource);
      const first = await placeOrder(user);
      const second = await placeOrder(user, { eventDate: '2026-12-13' });

      const numbers = await Promise.all(
        [first, second].map(async (order) => {
          const response = await get(
            `/orders/${order.id}/invoices`,
            user,
          ).expect(200);
          return response.body[0].number as string;
        }),
      );

      expect(numbers).toEqual(['FM/2026/0001/01', 'FM/2026/0002/01']);
    });
  });

  describe('once issued, it never changes', () => {
    it('not when the catalogue, the city or the add-ons are edited afterwards', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user, {
        addons: [{ code: 'backdrop', qty: 1 }],
      });
      const before = await get(
        `/invoices/${order.invoices[0].id}`,
        user,
      ).expect(200);

      await dataSource
        .getRepository(ServicePackage)
        .update(shop.basic.id, { price: 9_999_999, label: 'Dirubah' });
      await dataSource
        .getRepository(Addon)
        .update(shop.backdrop.id, { price: 1, label: 'Dirubah juga' });
      await dataSource
        .getRepository(Location)
        .update(shop.city.id, { name: 'Kota Lain' });
      const after = await get(`/invoices/${order.invoices[0].id}`, user).expect(
        200,
      );

      expect(after.body).toEqual(before.body);
      expect(after.body.snapshot.items[0]).toMatchObject({
        label: 'Basic 2 Jam',
        unitPrice: 1_400_000,
      });
      expect(after.body.snapshot.event.city).toBe('Surabaya');
    });

    it('even when the package is deleted outright', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);
      await dataSource.getRepository(ServicePackage).delete(shop.basic.id);

      const response = await get(
        `/invoices/${order.invoices[0].id}`,
        user,
      ).expect(200);

      expect(response.body.snapshot.items[0].label).toBe('Basic 2 Jam');
    });
  });

  describe('who may read them', () => {
    it('the customer whose order it is', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      await get(`/invoices/${order.invoices[0].id}`, user).expect(200);
      await get(`/orders/${order.id}/invoices`, user).expect(200);
    });

    it.each([UserRole.Operator, UserRole.Admin])('an %s', async (role) => {
      const { user } = await createUser(dataSource);
      const { user: staff } = await createUser(dataSource, { role });
      const order = await placeOrder(user);

      await get(`/invoices/${order.invoices[0].id}`, staff).expect(200);
      await get(`/orders/${order.id}/invoices`, staff).expect(200);
    });

    it('not another customer: 403, and the invoice is not in the answer', async () => {
      const { user } = await createUser(dataSource);
      const { user: stranger } = await createUser(dataSource);
      const order = await placeOrder(user);

      const one = await get(
        `/invoices/${order.invoices[0].id}`,
        stranger,
      ).expect(403);
      const list = await get(`/orders/${order.id}/invoices`, stranger).expect(
        403,
      );

      for (const response of [one, list]) {
        expect(response.body.code).toBe('FORBIDDEN');
        expect(JSON.stringify(response.body)).not.toContain('FM/2026');
        expect(JSON.stringify(response.body)).not.toContain('Bank Contoh');
      }
    });

    it('not someone who is not signed in', async () => {
      const { user } = await createUser(dataSource);
      const order = await placeOrder(user);

      await get(`/invoices/${order.invoices[0].id}`).expect(401);
      await get(`/orders/${order.id}/invoices`).expect(401);
    });

    it('an invoice or an order that does not exist is 404', async () => {
      const { user } = await createUser(dataSource);
      const missing = '00000000-0000-4000-8000-000000000000';

      const invoice = await get(`/invoices/${missing}`, user).expect(404);
      const order = await get(`/orders/${missing}/invoices`, user).expect(404);

      expect(invoice.body.code).toBe('INVOICE_NOT_FOUND');
      expect(order.body.code).toBe('ORDER_NOT_FOUND');
    });

    it('an id that is not an id is 400', async () => {
      const { user } = await createUser(dataSource);

      await get('/invoices/not-an-id', user).expect(400);
      await get('/orders/not-an-id/invoices', user).expect(400);
    });
  });
});
