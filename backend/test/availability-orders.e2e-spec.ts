import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { DateHolds } from '../src/availability/date-holds';
import { OrderStatus } from '../src/orders/order.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import {
  createLocation,
  createOrder,
  createSlot,
  createUser,
} from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import { createShop, NOON_3_NOV, orderBody, type Shop } from './helpers/shop';
import { createTestApp } from './helpers/test-app';

/**
 * Phase 3 showed the calendar's three states with a stand-in for "how many orders hold a day".
 * Here nothing is stood in for: the days are held by real orders, in the real table.
 */
describe('Availability with real orders (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;
  let shop: Shop;

  const calendar = async (locationId: string, month = '2026-12') =>
    (
      await request(app.getHttpServer())
        .get(`${API}/locations/${locationId}/availability`)
        .query({ month })
        .expect(200)
    ).body as { date: string; state: string }[];

  const stateOn = async (locationId: string, date: string) =>
    (await calendar(locationId, date.slice(0, 7))).find(
      (day) => day.date === date,
    )?.state;

  /** An order that holds its day: enough has been paid for it. */
  const hold = (
    user: { id: string },
    city: { id: string },
    date: string,
    overrides = {},
  ) =>
    createOrder(dataSource, user, city, {
      eventDate: date,
      total: 1_400_000,
      amountPaid: 500_000,
      holdsDate: true,
      status: OrderStatus.PartiallyPaid,
      ...overrides,
    });

  beforeAll(async () => {
    ({ app, dataSource, clock, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    clock.set(NOON_3_NOV);
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is counted by the real class, not by a stand-in', () => {
    expect(app.get(DateHolds).constructor.name).toBe('OrderDateHolds');
  });

  describe('which orders take a place', () => {
    beforeEach(async () => {
      shop = await createShop(dataSource, { cityCapacity: 1 });
    });

    it('an order that holds its day makes it full', async () => {
      const { user } = await createUser(dataSource);
      await hold(user, shop.city, '2026-12-12');

      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe('full');
    });

    it('an order that has only been placed takes nothing', async () => {
      const { user } = await createUser(dataSource);
      await createOrder(dataSource, user, shop.city, {
        eventDate: '2026-12-12',
      });

      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe(
        'available',
      );
    });

    it('so a customer placing an order through the API leaves the day free', async () => {
      const { user } = await createUser(dataSource);

      await request(app.getHttpServer())
        .post(`${API}/orders`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .send(orderBody(shop))
        .expect(201);

      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe(
        'available',
      );
    });

    it('a cancelled order that held nothing takes nothing', async () => {
      const { user } = await createUser(dataSource);
      await createOrder(dataSource, user, shop.city, {
        eventDate: '2026-12-12',
        status: OrderStatus.Cancelled,
        cancelledAt: new Date('2026-11-03T00:00:00Z'),
      });

      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe(
        'available',
      );
    });

    it('another city’s order does not take this city’s day', async () => {
      const { user } = await createUser(dataSource);
      const malang = await createLocation(dataSource, { name: 'Malang' });
      await hold(user, malang, '2026-12-12');

      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe(
        'available',
      );
      await expect(stateOn(malang.id, '2026-12-12')).resolves.toBe('full');
    });

    it('only its own day is taken, not the days around it', async () => {
      const { user } = await createUser(dataSource);
      await hold(user, shop.city, '2026-12-12');

      const days = await calendar(shop.city.id);

      expect(days.filter((day) => day.state === 'full')).toEqual([
        { date: '2026-12-12', state: 'full' },
      ]);
    });

    it('holds on the first and the last day of the month are counted too', async () => {
      const { user } = await createUser(dataSource);
      await hold(user, shop.city, '2026-12-01');
      await hold(user, shop.city, '2026-12-31');

      const days = await calendar(shop.city.id);

      expect(
        days.filter((day) => day.state === 'full').map((d) => d.date),
      ).toEqual(['2026-12-01', '2026-12-31']);
    });

    it('an order of another month does not leak into this one', async () => {
      const { user } = await createUser(dataSource);
      await hold(user, shop.city, '2027-01-05');

      const days = await calendar(shop.city.id);

      expect(days.every((day) => day.state === 'available')).toBe(true);
    });
  });

  describe('a city that runs two events a day', () => {
    beforeEach(async () => {
      shop = await createShop(dataSource, { cityCapacity: 2 });
    });

    it('one held order makes the day half taken, and a second makes it full', async () => {
      const { user } = await createUser(dataSource);
      const { user: other } = await createUser(dataSource);

      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe(
        'available',
      );
      await hold(user, shop.city, '2026-12-12');
      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe('half');
      await hold(other, shop.city, '2026-12-12');
      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe('full');
    });

    it('a day’s own capacity changes what the same orders mean', async () => {
      const { user } = await createUser(dataSource);
      await createSlot(dataSource, shop.city, '2026-12-12', {
        capacityOverride: 1,
      });
      await hold(user, shop.city, '2026-12-12');

      await expect(stateOn(shop.city.id, '2026-12-12')).resolves.toBe('full');
    });

    it('a half-taken day can still be ordered, and a full one cannot', async () => {
      const { user: customer } = await createUser(dataSource);
      const { user: first } = await createUser(dataSource);
      const { user: second } = await createUser(dataSource);
      const place = () =>
        request(app.getHttpServer())
          .post(`${API}/orders`)
          .set('Authorization', bearer(accessTokenFor(app, customer)))
          .send(orderBody(shop));

      await hold(first, shop.city, '2026-12-12');
      await place().expect(201);
      await hold(second, shop.city, '2026-12-12');
      const refused = await place().expect(409);

      expect(refused.body.code).toBe('DATE_UNAVAILABLE');
    });
  });

  describe('the public answer', () => {
    it('still carries a date and a label, and no count, with real orders behind it', async () => {
      shop = await createShop(dataSource, { cityCapacity: 2 });
      const { user } = await createUser(dataSource);
      await hold(user, shop.city, '2026-12-12', {
        customerName: 'Rahasia Pelanggan',
        code: 'FM-2026-7777',
      });

      const response = await request(app.getHttpServer())
        .get(`${API}/locations/${shop.city.id}/availability`)
        .query({ month: '2026-12' })
        .expect(200);

      for (const day of response.body as Record<string, unknown>[]) {
        expect(Object.keys(day).sort()).toEqual(['date', 'state']);
      }
      expect(response.text).not.toContain('Rahasia Pelanggan');
      expect(response.text).not.toContain('FM-2026-7777');
    });
  });

  describe('the count itself', () => {
    it('is a map of text dates to whole numbers, the range inclusive at both ends', async () => {
      shop = await createShop(dataSource, { cityCapacity: 3 });
      const { user } = await createUser(dataSource);
      await hold(user, shop.city, '2026-12-10');
      await hold(user, shop.city, '2026-12-12');
      await hold(user, shop.city, '2026-12-12');
      await hold(user, shop.city, '2026-12-14');

      const counts = await app
        .get(DateHolds)
        .countByDate(shop.city.id, '2026-12-10', '2026-12-14');

      expect([...counts.entries()]).toEqual(
        expect.arrayContaining([
          ['2026-12-10', 1],
          ['2026-12-12', 2],
          ['2026-12-14', 1],
        ]),
      );
      expect(counts.size).toBe(3);
      const narrower = await app
        .get(DateHolds)
        .countByDate(shop.city.id, '2026-12-11', '2026-12-13');
      expect([...narrower.entries()]).toEqual([['2026-12-12', 2]]);
    });
  });
});
