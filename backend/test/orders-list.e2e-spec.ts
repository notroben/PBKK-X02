import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { OrderStatus } from '../src/orders/order.entity';
import { UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { countRows, resetDatabase } from './helpers/database';
import {
  createLocation,
  createOrder,
  createUser,
  type OrderOverrides,
} from './helpers/factories';
import { createTestApp } from './helpers/test-app';

interface Row {
  code: string;
  [key: string]: unknown;
}

describe('Order lists (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let resetThrottle: () => void;

  const get = (
    path: string,
    user: Parameters<typeof accessTokenFor>[1],
    query: Record<string, string | number> = {},
  ) =>
    request(app.getHttpServer())
      .get(`${API}${path}`)
      .query(query)
      .set('Authorization', bearer(accessTokenFor(app, user)));

  const codesOf = (response: { body: { data: Row[] } }) =>
    response.body.data.map((row) => row.code);

  beforeAll(async () => {
    ({ app, dataSource, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('my orders', () => {
    it('a customer sees their own and nobody else’s', async () => {
      const { user: budi } = await createUser(dataSource);
      const { user: sari } = await createUser(dataSource);
      const city = await createLocation(dataSource);
      await createOrder(dataSource, budi, city, { code: 'FM-2026-0001' });
      await createOrder(dataSource, sari, city, { code: 'FM-2026-0002' });

      const response = await get('/orders', budi).expect(200);

      expect(codesOf(response)).toEqual(['FM-2026-0001']);
      expect(response.body.meta.total).toBe(1);
    });

    it('is empty for someone who has ordered nothing', async () => {
      const { user } = await createUser(dataSource);

      const response = await get('/orders', user).expect(200);

      expect(response.body).toEqual({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });
    });

    it('each order is a summary: what, where, when, how much, and whether the date is held', async () => {
      const { user } = await createUser(dataSource);
      const city = await createLocation(dataSource, { name: 'Surabaya' });
      const order = await createOrder(dataSource, user, city, {
        code: 'FM-2026-0007',
        eventDate: '2026-12-12',
        total: 1_750_000,
        packageLabel: 'Premium 4 Jam',
        createdAt: new Date('2026-11-03T05:00:00Z'),
      });

      const response = await get('/orders', user).expect(200);

      expect(response.body.data).toEqual([
        {
          id: order.id,
          code: 'FM-2026-0007',
          status: 'awaiting_payment',
          eventDate: '2026-12-12',
          city: 'Surabaya',
          packageLabel: 'Premium 4 Jam',
          total: 1_750_000,
          amountPaid: 0,
          dateLocked: false,
          createdAt: '2026-11-03T05:00:00.000Z',
        },
      ]);
    });

    it('newest first', async () => {
      const { user } = await createUser(dataSource);
      const city = await createLocation(dataSource);
      for (const [code, createdAt] of [
        ['FM-2026-0001', '2026-11-01T00:00:00Z'],
        ['FM-2026-0003', '2026-11-03T00:00:00Z'],
        ['FM-2026-0002', '2026-11-02T00:00:00Z'],
      ]) {
        await createOrder(dataSource, user, city, {
          code,
          createdAt: new Date(createdAt),
        });
      }

      const response = await get('/orders', user).expect(200);

      expect(codesOf(response)).toEqual([
        'FM-2026-0003',
        'FM-2026-0002',
        'FM-2026-0001',
      ]);
    });

    describe('paging', () => {
      beforeEach(async () => {
        const { user } = await createUser(dataSource, {
          email: 'pager@example.com',
        });
        const city = await createLocation(dataSource);
        for (let i = 1; i <= 25; i++) {
          // Every order was placed in the same instant, the case where an ordering with no
          // tie-breaker would repeat one order and skip another between two pages.
          await createOrder(dataSource, user, city, {
            code: `FM-2026-${String(i).padStart(4, '0')}`,
            createdAt: new Date('2026-11-03T05:00:00Z'),
          });
        }
      });

      const asPager = async () =>
        (
          await dataSource.query(
            `SELECT id, role FROM users WHERE email = 'pager@example.com'`,
          )
        )[0] as { id: string; role: UserRole };

      it('twenty to a page unless asked otherwise', async () => {
        const response = await get('/orders', await asPager()).expect(200);

        expect(response.body.data).toHaveLength(20);
        expect(response.body.meta).toEqual({
          page: 1,
          limit: 20,
          total: 25,
          totalPages: 2,
        });
      });

      it('the last page holds the rest', async () => {
        const response = await get('/orders', await asPager(), {
          page: 2,
        }).expect(200);

        expect(response.body.data).toHaveLength(5);
      });

      it('walking the pages shows every order exactly once', async () => {
        const user = await asPager();
        const seen: string[] = [];

        for (let page = 1; page <= 5; page++) {
          const response = await get('/orders', user, {
            page,
            limit: 6,
          }).expect(200);
          seen.push(...codesOf(response));
        }

        expect(seen).toHaveLength(25);
        expect(new Set(seen).size).toBe(25);
      });

      it('a page past the end is empty, with the true total', async () => {
        const response = await get('/orders', await asPager(), {
          page: 9,
        }).expect(200);

        expect(response.body.data).toEqual([]);
        expect(response.body.meta.total).toBe(25);
      });

      it.each([
        ['page 0', { page: 0 }],
        ['a negative page', { page: -1 }],
        ['a page that is not a number', { page: 'two' }],
        ['a page beyond any list', { page: 10_001 }],
        ['limit 0', { limit: 0 }],
        ['limit over the maximum', { limit: 101 }],
        ['a limit that is not whole', { limit: 1.5 }],
      ])('refuses %s', async (_name, query) => {
        await get('/orders', await asPager(), query).expect(400);
      });
    });

    describe('filters', () => {
      let budi: { id: string; role: UserRole };

      beforeEach(async () => {
        ({ user: budi } = await createUser(dataSource));
        const city = await createLocation(dataSource);
        const make = (overrides: OrderOverrides) =>
          createOrder(dataSource, budi, city, overrides);
        await make({
          code: 'FM-2026-0142',
          eventDate: '2026-12-05',
          status: OrderStatus.AwaitingPayment,
        });
        await make({
          code: 'FM-2026-0143',
          eventDate: '2026-12-12',
          status: OrderStatus.Cancelled,
          cancelledAt: new Date('2026-11-04T00:00:00Z'),
        });
        await make({
          code: 'FM-2026-0200',
          eventDate: '2026-12-20',
          status: OrderStatus.AwaitingPayment,
        });
      });

      const filtered = async (query: Record<string, string>) =>
        codesOf(await get('/orders', budi, query).expect(200)).sort();

      it('by status', async () => {
        await expect(filtered({ status: 'cancelled' })).resolves.toEqual([
          'FM-2026-0143',
        ]);
        await expect(filtered({ status: 'awaiting_payment' })).resolves.toEqual(
          ['FM-2026-0142', 'FM-2026-0200'],
        );
        await expect(filtered({ status: 'paid' })).resolves.toEqual([]);
      });

      it('by the event date, both ends included', async () => {
        await expect(
          filtered({ from: '2026-12-05', to: '2026-12-12' }),
        ).resolves.toEqual(['FM-2026-0142', 'FM-2026-0143']);
        await expect(filtered({ from: '2026-12-06' })).resolves.toEqual([
          'FM-2026-0143',
          'FM-2026-0200',
        ]);
        await expect(filtered({ to: '2026-12-04' })).resolves.toEqual([]);
      });

      it('by part of the code, ignoring case', async () => {
        await expect(filtered({ q: '0142' })).resolves.toEqual([
          'FM-2026-0142',
        ]);
        await expect(filtered({ q: 'fm-2026-014' })).resolves.toEqual([
          'FM-2026-0142',
          'FM-2026-0143',
        ]);
        await expect(filtered({ q: 'nothing' })).resolves.toEqual([]);
      });

      it('the characters of a search are the characters themselves, not wildcards', async () => {
        await expect(filtered({ q: '%' })).resolves.toEqual([]);
        await expect(filtered({ q: '_' })).resolves.toEqual([]);
        await expect(filtered({ q: '0_42' })).resolves.toEqual([]);
        await expect(filtered({ q: '\\' })).resolves.toEqual([]);
      });

      it('SQL typed into a search is only text', async () => {
        await expect(
          filtered({ q: `'; DROP TABLE orders; --` }),
        ).resolves.toEqual([]);

        expect(await countRows(dataSource, 'orders')).toBe(3);
      });

      it('filters combine', async () => {
        await expect(
          filtered({ status: 'awaiting_payment', from: '2026-12-10' }),
        ).resolves.toEqual(['FM-2026-0200']);
      });

      it('a start after the end is refused, and says so', async () => {
        const response = await get('/orders', budi, {
          from: '2026-12-20',
          to: '2026-12-01',
        }).expect(400);

        expect(response.body.code).toBe('INVALID_DATE_RANGE');
      });

      it.each([
        ['a status that does not exist', { status: 'bogus' }],
        ['a date that does not exist', { from: '2026-02-30' }],
        ['a date that is not a date', { to: 'tomorrow' }],
        ['a search that is far too long', { q: 'x'.repeat(31) }],
      ])('refuses %s', async (_name, query) => {
        const response = await get('/orders', budi, query).expect(400);

        expect(response.body.code).toBe('VALIDATION_FAILED');
      });
    });

    describe('who may ask', () => {
      it('not someone who is not signed in', async () => {
        await request(app.getHttpServer()).get(`${API}/orders`).expect(401);
      });

      it.each([UserRole.Operator, UserRole.Admin])(
        'not an %s: staff list orders from /staff/orders',
        async (role) => {
          const { user } = await createUser(dataSource, { role });

          await get('/orders', user).expect(403);
        },
      );
    });
  });

  describe('all orders, for staff', () => {
    let staff: { id: string; role: UserRole };
    let surabaya: { id: string };
    let malang: { id: string };

    beforeEach(async () => {
      ({ user: staff } = await createUser(dataSource, {
        role: UserRole.Operator,
      }));
      const { user: budi } = await createUser(dataSource);
      const { user: sari } = await createUser(dataSource);
      surabaya = await createLocation(dataSource, { name: 'Surabaya' });
      malang = await createLocation(dataSource, { name: 'Malang' });

      await createOrder(dataSource, budi, surabaya, {
        code: 'FM-2026-0142',
        customerName: 'Budi Santoso',
        customerWhatsapp: '6281234567890',
        eventDate: '2026-12-05',
        status: OrderStatus.AwaitingPayment,
        createdAt: new Date('2026-11-01T00:00:00Z'),
      });
      await createOrder(dataSource, sari, malang, {
        code: 'FM-2026-0143',
        customerName: 'Sari Wulandari',
        customerWhatsapp: '6285712345678',
        eventDate: '2026-12-12',
        status: OrderStatus.PartiallyPaid,
        amountPaid: 500_000,
        createdAt: new Date('2026-11-02T00:00:00Z'),
      });
      await createOrder(dataSource, sari, surabaya, {
        code: 'FM-2026-0144',
        customerName: 'Sari Wulandari',
        customerWhatsapp: '6285712345678',
        eventDate: '2026-12-20',
        status: OrderStatus.Paid,
        amountPaid: 1_400_000,
        createdAt: new Date('2026-11-03T00:00:00Z'),
      });
      await createOrder(dataSource, budi, malang, {
        code: 'FM-2026-0145',
        customerName: 'Budi Santoso',
        customerWhatsapp: '6281234567890',
        eventDate: '2026-12-28',
        status: OrderStatus.Cancelled,
        cancelledAt: new Date('2026-11-04T00:00:00Z'),
        createdAt: new Date('2026-11-04T00:00:00Z'),
      });
    });

    const search = async (query: Record<string, string | number>) =>
      codesOf(await get('/staff/orders', staff, query).expect(200));

    describe('who may ask', () => {
      it.each([UserRole.Operator, UserRole.Admin])('an %s', async (role) => {
        const { user } = await createUser(dataSource, { role });

        await get('/staff/orders', user).expect(200);
      });

      it('not a customer', async () => {
        const { user } = await createUser(dataSource);

        const response = await get('/staff/orders', user).expect(403);

        expect(response.body.code).toBe('FORBIDDEN');
      });

      it('not someone who is not signed in', async () => {
        await request(app.getHttpServer())
          .get(`${API}/staff/orders`)
          .expect(401);
      });
    });

    it('sees every customer’s orders, newest first, with who to call', async () => {
      const response = await get('/staff/orders', staff).expect(200);

      expect(codesOf(response)).toEqual([
        'FM-2026-0145',
        'FM-2026-0144',
        'FM-2026-0143',
        'FM-2026-0142',
      ]);
      expect(response.body.data[3]).toEqual({
        id: expect.any(String),
        code: 'FM-2026-0142',
        status: 'awaiting_payment',
        eventDate: '2026-12-05',
        city: 'Surabaya',
        packageLabel: 'Basic 2 Jam',
        total: 1_400_000,
        amountPaid: 0,
        dateLocked: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        customerName: 'Budi Santoso',
        customerWhatsapp: '6281234567890',
        paymentChoice: 'full',
      });
      expect(response.body.meta.total).toBe(4);
    });

    describe('search', () => {
      it.each([
        ['the whole code', 'FM-2026-0143', ['FM-2026-0143']],
        ['part of a code', '0144', ['FM-2026-0144']],
        ['a code in lower case', 'fm-2026-0142', ['FM-2026-0142']],
        ['part of a name', 'wulan', ['FM-2026-0144', 'FM-2026-0143']],
        ['a name in capitals', 'BUDI', ['FM-2026-0145', 'FM-2026-0142']],
        ['the full name', 'Budi Santoso', ['FM-2026-0145', 'FM-2026-0142']],
        [
          'a number as the customer wrote it',
          '081234567890',
          ['FM-2026-0145', 'FM-2026-0142'],
        ],
        [
          'a number written with dashes',
          '0812-3456-7890',
          ['FM-2026-0145', 'FM-2026-0142'],
        ],
        [
          'a number in international form',
          '6285712345678',
          ['FM-2026-0144', 'FM-2026-0143'],
        ],
        [
          'a number with a plus',
          '+6285712345678',
          ['FM-2026-0144', 'FM-2026-0143'],
        ],
        [
          'a piece from the middle of a number',
          '5712345',
          ['FM-2026-0144', 'FM-2026-0143'],
        ],
        [
          'a name and a code together: every word must match',
          'sari 0143',
          ['FM-2026-0143'],
        ],
        ['words that cannot all match', 'budi 0143', []],
        ['nothing that exists', 'zzzz', []],
      ])('finds %s', async (_name, q, expected) => {
        await expect(search({ q })).resolves.toEqual(expected);
      });

      it('two digits are not enough to be a number, and match nothing', async () => {
        await expect(search({ q: '08' })).resolves.toEqual([]);
      });

      it.each(['%', '_', '\\', '0_43', "'; DROP TABLE orders; --"])(
        'the characters of %p are the characters themselves',
        async (q) => {
          await expect(search({ q })).resolves.toEqual([]);

          expect(await countRows(dataSource, 'orders')).toBe(4);
        },
      );

      it('only the first five words count', async () => {
        const response = await get('/staff/orders', staff, {
          q: 'budi santoso budi santoso budi zzzz',
        }).expect(200);

        expect(codesOf(response)).toEqual(['FM-2026-0145', 'FM-2026-0142']);
      });
    });

    describe('filters', () => {
      it('by status', async () => {
        await expect(search({ status: 'paid' })).resolves.toEqual([
          'FM-2026-0144',
        ]);
      });

      it('by city', async () => {
        await expect(search({ locationId: malang.id })).resolves.toEqual([
          'FM-2026-0145',
          'FM-2026-0143',
        ]);
      });

      it('by the event dates, both ends included', async () => {
        await expect(
          search({ eventFrom: '2026-12-12', eventTo: '2026-12-20' }),
        ).resolves.toEqual(['FM-2026-0144', 'FM-2026-0143']);
      });

      it('to find what still has to be paid, and the rest', async () => {
        await expect(search({ unpaid: 'true' })).resolves.toEqual([
          'FM-2026-0143',
          'FM-2026-0142',
        ]);
        await expect(search({ unpaid: 'false' })).resolves.toEqual([
          'FM-2026-0145',
          'FM-2026-0144',
        ]);
      });

      it('together', async () => {
        await expect(
          search({ unpaid: 'true', locationId: surabaya.id, q: 'budi' }),
        ).resolves.toEqual(['FM-2026-0142']);
      });

      it('a start after the end is refused', async () => {
        const response = await get('/staff/orders', staff, {
          eventFrom: '2026-12-20',
          eventTo: '2026-12-01',
        }).expect(400);

        expect(response.body.code).toBe('INVALID_DATE_RANGE');
      });
    });

    describe('sorting', () => {
      it.each([
        [
          'newest',
          ['FM-2026-0145', 'FM-2026-0144', 'FM-2026-0143', 'FM-2026-0142'],
        ],
        [
          'oldest',
          ['FM-2026-0142', 'FM-2026-0143', 'FM-2026-0144', 'FM-2026-0145'],
        ],
        [
          'event',
          ['FM-2026-0142', 'FM-2026-0143', 'FM-2026-0144', 'FM-2026-0145'],
        ],
        [
          '-event',
          ['FM-2026-0145', 'FM-2026-0144', 'FM-2026-0143', 'FM-2026-0142'],
        ],
      ])('by %s', async (sort, expected) => {
        await expect(search({ sort })).resolves.toEqual(expected);
      });

      it('orders that tie come out in a fixed order, so paging never repeats or skips one', async () => {
        const { user } = await createUser(dataSource);
        for (let i = 0; i < 12; i++) {
          await createOrder(dataSource, user, surabaya, {
            code: `FM-2026-${1000 + i}`,
            eventDate: '2027-01-15',
            createdAt: new Date('2026-11-05T00:00:00Z'),
          });
        }
        const seen: string[] = [];

        for (let page = 1; page <= 4; page++) {
          seen.push(
            ...(await search({
              q: 'FM-2026-10',
              sort: 'event',
              page,
              limit: 4,
            })),
          );
        }

        expect(seen).toHaveLength(12);
        expect(new Set(seen).size).toBe(12);
      });
    });

    it.each([
      ['a status that does not exist', { status: 'bogus' }],
      ['a city that is not an id', { locationId: 'surabaya' }],
      ['a date that does not exist', { eventFrom: '2026-13-01' }],
      ['unpaid that is neither true nor false', { unpaid: 'maybe' }],
      ['a sort that does not exist', { sort: 'cheapest' }],
      ['a search that is far too long', { q: 'x'.repeat(61) }],
      ['a page of zero', { page: 0 }],
      ['a limit over the maximum', { limit: 101 }],
    ])('refuses %s', async (_name, query) => {
      const response = await get('/staff/orders', staff, query).expect(400);

      expect(response.body.code).toBe('VALIDATION_FAILED');
    });
  });
});
