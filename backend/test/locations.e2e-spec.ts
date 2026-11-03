import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { AvailabilitySlot } from '../src/availability/availability-slot.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createLocation, createSlot, createUser } from './helpers/factories';
import { createTestApp } from './helpers/test-app';

interface City {
  id: string;
  slug: string;
  name: string;
}

describe('Locations (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let resetThrottle: () => void;

  const list = () => request(app.getHttpServer()).get(`${API}/locations`);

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

  describe('GET /locations', () => {
    it('is open to anyone, and an empty list when there is no city', async () => {
      const response = await list().expect(200);

      expect(response.body).toEqual([]);
    });

    it('also answers a signed-in customer', async () => {
      const city = await createLocation(dataSource);
      const { user } = await createUser(dataSource);

      const response = await list()
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);

      expect((response.body as City[]).map((c) => c.id)).toEqual([city.id]);
    });

    it('lists only the cities that are switched on', async () => {
      const on = await createLocation(dataSource, { name: 'On' });
      await createLocation(dataSource, { name: 'Off', isActive: false });

      const response = await list().expect(200);

      expect((response.body as City[]).map((c) => c.id)).toEqual([on.id]);
    });

    it('puts them in the order the admin chose, then by name', async () => {
      await createLocation(dataSource, { name: 'Zeta', sortOrder: 10 });
      await createLocation(dataSource, { name: 'Beta', sortOrder: 30 });
      await createLocation(dataSource, { name: 'Alpha', sortOrder: 30 });
      await createLocation(dataSource, { name: 'Omega', sortOrder: 20 });

      const response = await list().expect(200);

      expect((response.body as City[]).map((c) => c.name)).toEqual([
        'Zeta',
        'Omega',
        'Alpha',
        'Beta',
      ]);
    });

    it("shows a city's id, slug and name, and nothing about its capacity", async () => {
      await createLocation(dataSource, {
        slug: 'surabaya',
        name: 'Surabaya',
        dailyCapacity: 7,
      });

      const response = await list().expect(200);

      expect(response.body).toEqual([
        { id: expect.any(String), slug: 'surabaya', name: 'Surabaya' },
      ]);
      expect(JSON.stringify(response.body)).not.toMatch(
        /capacity|active|sort/i,
      );
    });

    it('is not a page: it carries no pagination envelope', async () => {
      await createLocation(dataSource);

      const response = await list().expect(200);

      expect(Array.isArray(response.body)).toBe(true);
    });
  });

  describe('what the database refuses even if the API were bypassed', () => {
    it.each([
      ['a capacity of 0', 0],
      ['a negative capacity', -1],
    ])('%s for a city', async (_name, capacity) => {
      await expect(
        dataSource.query(
          `INSERT INTO locations (slug, name, daily_capacity) VALUES ('x', 'X', $1)`,
          [capacity],
        ),
      ).rejects.toThrow('locations_capacity_chk');
    });

    it('two cities with the same slug', async () => {
      await createLocation(dataSource, { slug: 'surabaya' });

      await expect(
        createLocation(dataSource, { slug: 'surabaya' }),
      ).rejects.toThrow('locations_slug_uq');
    });

    it.each([
      ['an override of 0', 0],
      ['a negative override', -2],
    ])('%s for a day', async (_name, override) => {
      const city = await createLocation(dataSource);

      await expect(
        dataSource.query(
          `INSERT INTO availability_slots (location_id, date, capacity_override) VALUES ($1, '2026-12-01', $2)`,
          [city.id, override],
        ),
      ).rejects.toThrow('availability_slots_capacity_chk');
    });

    it('no override at all is fine: it means "use the city\'s"', async () => {
      const city = await createLocation(dataSource);

      const slot = await createSlot(dataSource, city, '2026-12-01');

      expect(slot.capacityOverride).toBeNull();
    });

    it('the same city and day twice', async () => {
      const city = await createLocation(dataSource);
      await createSlot(dataSource, city, '2026-12-01');

      await expect(createSlot(dataSource, city, '2026-12-01')).rejects.toThrow(
        'availability_slots_location_date_uq',
      );
    });

    it('but the same day in two cities is fine', async () => {
      const a = await createLocation(dataSource);
      const b = await createLocation(dataSource);

      await createSlot(dataSource, a, '2026-12-01');
      await createSlot(dataSource, b, '2026-12-01');

      const [{ n }] = await dataSource.query<{ n: number }[]>(
        'SELECT count(*)::int AS n FROM availability_slots',
      );
      expect(n).toBe(2);
    });

    it('a day for a city that does not exist', async () => {
      await expect(
        dataSource.query(
          `INSERT INTO availability_slots (location_id, date) VALUES ('00000000-0000-4000-8000-000000000000', '2026-12-01')`,
        ),
      ).rejects.toThrow('foreign key');
    });

    it('a date that is not on the calendar', async () => {
      const city = await createLocation(dataSource);

      await expect(
        dataSource.query(
          `INSERT INTO availability_slots (location_id, date) VALUES ($1, '2026-02-30')`,
          [city.id],
        ),
      ).rejects.toThrow('out of range');
    });

    it("a city's days go with the city", async () => {
      const city = await createLocation(dataSource);
      await createSlot(dataSource, city, '2026-12-01');
      await createSlot(dataSource, city, '2026-12-02', { isBlocked: true });

      await dataSource.query('DELETE FROM locations WHERE id = $1', [city.id]);

      await expect(
        dataSource.query('SELECT 1 FROM availability_slots'),
      ).resolves.toEqual([]);
    });
  });

  describe('how a day is stored', () => {
    it('comes back as the text 2026-12-25, not as a moment in time that a time zone can move', async () => {
      const city = await createLocation(dataSource);
      await createSlot(dataSource, city, '2026-12-25');

      const slot = await dataSource
        .getRepository(AvailabilitySlot)
        .findOneByOrFail({ locationId: city.id });

      expect(typeof slot.date).toBe('string');
      expect(slot.date).toBe('2026-12-25');
    });
  });
});
