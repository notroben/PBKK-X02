import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { ServicePackage } from '../src/catalogue/entities/service-package.entity';
import { UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { countRows, resetDatabase } from './helpers/database';
import { createOrder, createSlot, createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import {
  createShop,
  EVENT_DATE,
  NOON_3_NOV,
  orderBody,
  quoteBody,
  type Shop,
} from './helpers/shop';
import { createTestApp } from './helpers/test-app';

describe('Quotes (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;
  let shop: Shop;

  const authorise = (user: Parameters<typeof accessTokenFor>[1]) =>
    bearer(accessTokenFor(app, user));

  const quote = (
    user: Parameters<typeof accessTokenFor>[1],
    body: Record<string, unknown>,
  ) =>
    request(app.getHttpServer())
      .post(`${API}/orders/quote`)
      .set('Authorization', authorise(user))
      .send(body);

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

  describe('who may ask', () => {
    it('a customer, and the answer is 200 because nothing is created', async () => {
      const { user } = await createUser(dataSource);

      await quote(user, quoteBody(shop)).expect(200);
    });

    it('not someone who is not signed in', async () => {
      await request(app.getHttpServer())
        .post(`${API}/orders/quote`)
        .send(quoteBody(shop))
        .expect(401);
    });

    it.each([UserRole.Operator, UserRole.Admin])('not an %s', async (role) => {
      const { user } = await createUser(dataSource, { role });

      await quote(user, quoteBody(shop)).expect(403);
    });
  });

  describe('the price', () => {
    it('is worked out from the catalogue, line by line', async () => {
      const { user } = await createUser(dataSource);

      const response = await quote(
        user,
        quoteBody(shop, {
          addons: [
            { code: 'extra-hour', qty: 1 },
            { code: 'backdrop', qty: 2 },
          ],
        }),
      ).expect(200);

      expect(response.body).toEqual({
        lines: [
          {
            kind: 'package',
            code: 'basic',
            label: 'Basic 2 Jam',
            qty: 1,
            unitPrice: 1_400_000,
            lineTotal: 1_400_000,
          },
          {
            kind: 'addon',
            code: 'extra-hour',
            label: 'Tambah durasi',
            qty: 1,
            unitPrice: 350_000,
            lineTotal: 350_000,
          },
          {
            kind: 'addon',
            code: 'backdrop',
            label: 'Backdrop custom',
            qty: 2,
            unitPrice: 250_000,
            lineTotal: 500_000,
          },
        ],
        total: 2_250_000,
        paymentChoice: 'full',
        dpRequired: 500_000,
        amountDueNow: 2_250_000,
        dpAllowed: true,
        balanceDueBy: null,
      });
    });

    it('for a deposit says what to pay now and when the rest is due', async () => {
      const { user } = await createUser(dataSource);

      const response = await quote(
        user,
        quoteBody(shop, { paymentChoice: 'dp' }),
      ).expect(200);

      expect(response.body).toMatchObject({
        paymentChoice: 'dp',
        amountDueNow: 500_000,
        balanceDueBy: '2026-12-09',
      });
    });

    it('is given before a date is chosen, but then a deposit is not decided', async () => {
      const { user } = await createUser(dataSource);
      const body = quoteBody(shop);
      delete body.locationId;
      delete body.eventDate;

      const response = await quote(user, body).expect(200);

      expect(response.body).toMatchObject({
        total: 1_400_000,
        dpAllowed: null,
        balanceDueBy: null,
      });
    });

    it('is given with only the package, since the add-ons and the payment choice may be left out', async () => {
      const { user } = await createUser(dataSource);

      const response = await quote(user, {
        serviceSlug: shop.service.slug,
        packageCode: 'premium',
      }).expect(200);

      expect(response.body).toMatchObject({
        total: 2_800_000,
        paymentChoice: 'full',
      });
    });

    it('says whether a deposit is possible for the date, even when the customer asked to pay in full', async () => {
      const { user } = await createUser(dataSource);

      const near = await quote(
        user,
        quoteBody(shop, { eventDate: '2026-11-05' }),
      ).expect(200);
      const far = await quote(user, quoteBody(shop)).expect(200);

      expect(near.body.dpAllowed).toBe(false);
      expect(far.body.dpAllowed).toBe(true);
    });

    it('follows the catalogue the moment it changes', async () => {
      const { user } = await createUser(dataSource);
      await dataSource
        .getRepository(ServicePackage)
        .update(shop.basic.id, { price: 1_500_000 });

      const response = await quote(user, quoteBody(shop)).expect(200);

      expect(response.body.total).toBe(1_500_000);
    });

    it('is exactly what the order is then charged', async () => {
      const { user } = await createUser(dataSource);
      const selections = [
        { addons: [] },
        { addons: [{ code: 'extra-hour', qty: 2 }] },
        {
          packageCode: 'premium',
          addons: [
            { code: 'video', qty: 1 },
            { code: 'backdrop', qty: 3 },
            { code: 'extra-hour', qty: 4 },
          ],
        },
        { paymentChoice: 'dp', addons: [{ code: 'backdrop', qty: 1 }] },
      ];

      for (const [index, selection] of selections.entries()) {
        const eventDate = `2026-12-${String(10 + index).padStart(2, '0')}`;
        const quoted = await quote(
          user,
          quoteBody(shop, { ...selection, eventDate }),
        ).expect(200);
        const placed = await request(app.getHttpServer())
          .post(`${API}/orders`)
          .set('Authorization', authorise(user))
          .send(orderBody(shop, { ...selection, eventDate }))
          .expect(201);

        expect(placed.body.total).toBe(quoted.body.total);
        expect(placed.body.payment.dpRequired).toBe(quoted.body.dpRequired);
        expect(placed.body.payment.balanceDueBy).toBe(quoted.body.balanceDueBy);
        expect(
          placed.body.items.map((item: { code: string; lineTotal: number }) => [
            item.code,
            item.lineTotal,
          ]),
        ).toEqual(
          quoted.body.lines.map((line: { code: string; lineTotal: number }) => [
            line.code,
            line.lineTotal,
          ]),
        );
      }
    });
  });

  describe('it changes nothing', () => {
    it('no order, no invoice and no email, however many times it is asked', async () => {
      const { user } = await createUser(dataSource);

      for (let i = 0; i < 3; i++)
        await quote(user, quoteBody(shop)).expect(200);

      for (const table of [
        'orders',
        'order_items',
        'invoices',
        'email_outbox',
      ]) {
        expect(await countRows(dataSource, table)).toBe(0);
      }
    });

    it('and does not even use up a number of the order codes', async () => {
      const { user } = await createUser(dataSource);

      await quote(user, quoteBody(shop)).expect(200);
      const placed = await request(app.getHttpServer())
        .post(`${API}/orders`)
        .set('Authorization', authorise(user))
        .send(orderBody(shop))
        .expect(201);

      expect(placed.body.code).toBe('FM-2026-0001');
    });
  });

  describe('what the client cannot decide', () => {
    it.each([
      ['a price', { price: 1 }],
      ['a total', { total: 1 }],
      ['a discount', { discount: 100 }],
      ['a voucher', { voucherCode: 'GRATIS' }],
    ])('refuses %s', async (_name, extra) => {
      const { user } = await createUser(dataSource);
      const [field] = Object.keys(extra);

      const response = await quote(user, quoteBody(shop, extra)).expect(400);

      expect(response.body.details).toEqual([
        expect.objectContaining({ field, code: 'UNKNOWN_FIELD' }),
      ]);
    });

    it('refuses the contact details of an order: a quote is not one', async () => {
      const { user } = await createUser(dataSource);

      const response = await quote(
        user,
        quoteBody(shop, { customerName: 'Budi' }),
      ).expect(400);

      expect(response.body.details).toEqual([
        expect.objectContaining({
          field: 'customerName',
          code: 'UNKNOWN_FIELD',
        }),
      ]);
    });
  });

  describe('the city and the date go together', () => {
    it('a date without a city is refused, and says which is missing', async () => {
      const { user } = await createUser(dataSource);
      const body = quoteBody(shop);
      delete body.locationId;

      const response = await quote(user, body).expect(400);

      expect(response.body.details).toEqual([
        expect.objectContaining({ field: 'locationId', code: 'IS_UUID' }),
      ]);
    });

    it('a city without a date is refused, and says which is missing', async () => {
      const { user } = await createUser(dataSource);
      const body = quoteBody(shop);
      delete body.eventDate;

      const response = await quote(user, body).expect(400);

      expect(response.body.details).toEqual([
        expect.objectContaining({ field: 'eventDate', code: 'INVALID_DATE' }),
      ]);
    });

    it.each([
      ['a city', { locationId: null }],
      ['a date', { eventDate: null }],
    ])('null for %s is refused too', async (_name, change) => {
      const { user } = await createUser(dataSource);

      await quote(user, quoteBody(shop, change)).expect(400);
    });
  });

  describe('the rules are the same as for an order', () => {
    it.each([
      [
        'an unknown service',
        { serviceSlug: 'no-such-service' },
        404,
        'SERVICE_NOT_FOUND',
      ],
      [
        'an unknown package',
        { packageCode: 'nonsense' },
        404,
        'PACKAGE_NOT_FOUND',
      ],
      [
        'an add-on that is not offered',
        { addons: [{ code: 'hologram', qty: 1 }] },
        422,
        'ADDON_NOT_ALLOWED',
      ],
      [
        'a top-tier add-on on the basic package',
        { addons: [{ code: 'video', qty: 1 }] },
        422,
        'ADDON_NEEDS_TOP_TIER',
      ],
      [
        'too many of an add-on',
        { addons: [{ code: 'backdrop', qty: 4 }] },
        422,
        'ADDON_QTY_EXCEEDED',
      ],
      [
        'the same add-on twice',
        {
          addons: [
            { code: 'backdrop', qty: 1 },
            { code: 'backdrop', qty: 1 },
          ],
        },
        422,
        'ADDON_DUPLICATED',
      ],
      [
        'a deposit too close to the event',
        { eventDate: '2026-11-05', paymentChoice: 'dp' },
        422,
        'DP_NOT_ALLOWED',
      ],
      [
        'a date inside the lead time',
        { eventDate: '2026-11-03' },
        422,
        'DATE_OUT_OF_RANGE',
      ],
      [
        'an unknown city',
        { locationId: '00000000-0000-4000-8000-000000000000' },
        404,
        'LOCATION_NOT_FOUND',
      ],
    ])('refuses %s', async (_name, change, status, code) => {
      const { user } = await createUser(dataSource);

      const response = await quote(user, quoteBody(shop, change)).expect(
        status,
      );

      expect(response.body.code).toBe(code);
    });

    it('refuses a deposit with no date to count from', async () => {
      const { user } = await createUser(dataSource);
      const body = quoteBody(shop, { paymentChoice: 'dp' });
      delete body.locationId;
      delete body.eventDate;

      const response = await quote(user, body).expect(422);

      expect(response.body.code).toBe('DP_NOT_ALLOWED');
    });

    it('refuses a day that is closed, and a day that is full, in the same words', async () => {
      const { user } = await createUser(dataSource);
      const { user: other } = await createUser(dataSource);
      await createSlot(dataSource, shop.city, '2026-12-20', {
        isBlocked: true,
      });
      await createOrder(dataSource, other, shop.city, {
        eventDate: '2026-12-21',
        total: 500_000,
        amountPaid: 500_000,
        holdsDate: true,
      });

      const closed = await quote(
        user,
        quoteBody(shop, { eventDate: '2026-12-20' }),
      ).expect(409);
      const full = await quote(
        user,
        quoteBody(shop, { eventDate: '2026-12-21' }),
      ).expect(409);

      expect(closed.body.code).toBe('DATE_UNAVAILABLE');
      expect(full.body.code).toBe('DATE_UNAVAILABLE');
      expect(full.body.message).toBe(closed.body.message);
    });

    it('still prices a day that is only half taken', async () => {
      const { user } = await createUser(dataSource);
      const { user: other } = await createUser(dataSource);
      await createSlot(dataSource, shop.city, EVENT_DATE, {
        capacityOverride: 2,
      });
      await createOrder(dataSource, other, shop.city, {
        eventDate: EVENT_DATE,
        total: 500_000,
        amountPaid: 500_000,
        holdsDate: true,
      });

      await quote(user, quoteBody(shop)).expect(200);
    });
  });

  describe('how often', () => {
    it('sixty a minute are answered, and the sixty-first is told to wait', async () => {
      const { user } = await createUser(dataSource);

      for (let i = 0; i < 60; i++) {
        await quote(user, quoteBody(shop)).expect(200);
      }
      const response = await quote(user, quoteBody(shop)).expect(429);

      expect(response.body.code).toBe('TOO_MANY_REQUESTS');
    });
  });
});
