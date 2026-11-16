import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import {
  SEED_ADDONS,
  SEED_SERVICES,
  seedCatalogue,
} from '../src/database/seeds/seed-catalogue';
import {
  SEED_CLOSED_DATES,
  SEED_LOCATIONS,
  seedLocations,
} from '../src/database/seeds/seed-locations';
import {
  DEMO_PASSWORD,
  SEED_ACCOUNTS,
  seedUsers,
} from '../src/database/seeds/seed-users';
import { UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer, logIn } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import type { FakeClock } from './helpers/fake-clock';
import { createTestApp } from './helpers/test-app';

describe('Seeds (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;

  beforeAll(async () => {
    ({ app, dataSource, clock, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates one admin, one operator and two customers', async () => {
    const result = await seedUsers(dataSource);

    expect(result.created).toHaveLength(4);
    expect(result.existing).toHaveLength(0);
    const counts = await dataSource.query(
      'SELECT role, count(*)::int AS n FROM users GROUP BY role ORDER BY role',
    );
    expect(counts).toEqual([
      { role: 'customer', n: 2 },
      { role: 'operator', n: 1 },
      { role: 'admin', n: 1 },
    ]);
  });

  it('gives every account the documented password, so the demo can log in as each', async () => {
    await seedUsers(dataSource);

    for (const account of SEED_ACCOUNTS) {
      const { accessToken } = await logIn(app, {
        email: account.email,
        password: DEMO_PASSWORD,
      });
      expect(accessToken).toBeTruthy();
    }
  });

  it('hashes each account separately, so identical passwords do not give identical hashes', async () => {
    await seedUsers(dataSource);

    const [{ distinct }] = await dataSource.query(
      'SELECT count(DISTINCT password_hash)::int AS distinct FROM users',
    );
    expect(distinct).toBe(SEED_ACCOUNTS.length);
  });

  it('can run again without changing anything', async () => {
    await seedUsers(dataSource);
    const before = await dataSource.query(
      'SELECT id, password_hash FROM users ORDER BY email',
    );

    const again = await seedUsers(dataSource);

    expect(again.created).toHaveLength(0);
    expect(again.existing).toHaveLength(4);
    await expect(
      dataSource.query('SELECT id, password_hash FROM users ORDER BY email'),
    ).resolves.toEqual(before);
  });

  it('never overwrites an account that exists, not even its password', async () => {
    await createUser(dataSource, {
      email: 'ADMIN@fotompel.test', // the same address, in another case
      role: UserRole.Admin,
      password: 'my-own-password-1',
    });

    const result = await seedUsers(dataSource);

    expect(result.existing).toContain('admin@fotompel.test');
    await expect(
      logIn(app, {
        email: 'admin@fotompel.test',
        password: 'my-own-password-1',
      }),
    ).resolves.toBeDefined();
  });

  describe('the catalogue', () => {
    const publicGet = (path: string) =>
      request(app.getHttpServer()).get(`${API}${path}`);

    it('creates three services with three packages each, four add-ons, and the rules that join them', async () => {
      const result = await seedCatalogue(dataSource);

      expect(result).toEqual({ services: 3, packages: 9, addons: 4, rules: 9 });
      expect(SEED_SERVICES).toHaveLength(3);
      expect(SEED_ADDONS).toHaveLength(4);
    });

    it('gives visitors a browsable catalogue, with a top tier and an add-on that needs it', async () => {
      await seedCatalogue(dataSource);

      const services = await publicGet('/services').expect(200);
      expect(services.body.data.map((s: { slug: string }) => s.slug)).toEqual([
        'photobooth-event',
        'videobooth-360',
        'ipadbooth-event',
      ]);
      for (const service of services.body.data) {
        expect(service.packageCount).toBe(3);
        expect(service.startingPrice).toBeGreaterThan(0);
      }

      const detail = await publicGet('/services/photobooth-event').expect(200);
      expect(
        detail.body.packages.filter((p: { isTopTier: boolean }) => p.isTopTier),
      ).toHaveLength(1);
      expect(detail.body.addons).toContainEqual(
        expect.objectContaining({
          code: 'extra-hour',
          requiresTopTier: true,
        }),
      );

      const packages = await publicGet('/packages?limit=100').expect(200);
      expect(packages.body.meta.total).toBe(9);
    });

    it('can run again without changing anything', async () => {
      await seedCatalogue(dataSource);

      const again = await seedCatalogue(dataSource);

      expect(again).toEqual({ services: 0, packages: 0, addons: 0, rules: 0 });
      const [{ n }] = await dataSource.query(
        'SELECT count(*)::int AS n FROM packages',
      );
      expect(n).toBe(9);
    });

    // Package codes repeat across services ("classic" is in all three), so a package is named
    // through its service.
    const OF_IPAD = `service_id = (SELECT id FROM services WHERE slug = 'ipadbooth-event')`;

    it('never overwrites what an admin has changed', async () => {
      await seedCatalogue(dataSource);
      await dataSource.query(
        `UPDATE services SET name = 'Renamed', is_active = false WHERE slug = 'ipadbooth-event'`,
      );
      await dataSource.query(
        `UPDATE packages SET price = 1 WHERE code = 'classic' AND ${OF_IPAD}`,
      );
      await dataSource.query(
        `UPDATE addons SET price = 2 WHERE code = 'magnet'`,
      );
      await dataSource.query(
        `DELETE FROM packages WHERE code = 'moderate' AND ${OF_IPAD}`,
      );

      await seedCatalogue(dataSource);

      const [service] = await dataSource.query(
        `SELECT name, is_active FROM services WHERE slug = 'ipadbooth-event'`,
      );
      expect(service).toEqual({ name: 'Renamed', is_active: false });
      const [pkg] = await dataSource.query(
        `SELECT price::int AS price FROM packages WHERE code = 'classic' AND ${OF_IPAD}`,
      );
      expect(pkg.price).toBe(1);
      const [addon] = await dataSource.query(
        `SELECT price::int AS price FROM addons WHERE code = 'magnet'`,
      );
      expect(addon.price).toBe(2);
      // A package the admin deleted stays deleted: a service that exists is left as it is.
      const gone = await dataSource.query(
        `SELECT 1 FROM packages WHERE code = 'moderate' AND ${OF_IPAD}`,
      );
      expect(gone).toEqual([]);
    });

    it('brings back a service that was deleted, and only that one', async () => {
      await seedCatalogue(dataSource);
      await dataSource.query(`DELETE FROM packages WHERE ${OF_IPAD}`);
      await dataSource.query(
        `DELETE FROM services WHERE slug = 'ipadbooth-event'`,
      );

      const result = await seedCatalogue(dataSource);

      // The iPadbooth service offers all four add-ons, so it brings four rules back.
      expect(result).toEqual({ services: 1, packages: 3, addons: 0, rules: 4 });
    });

    describe('is priced as the public service page prices it', () => {
      let customer: Awaited<ReturnType<typeof createUser>>['user'];

      const quote = (
        serviceSlug: string,
        packageCode: string,
        addons: { code: string; qty: number }[] = [],
      ) =>
        request(app.getHttpServer())
          .post(`${API}/orders/quote`)
          .set('Authorization', bearer(accessTokenFor(app, customer)))
          .send({ serviceSlug, packageCode, addons });

      beforeEach(async () => {
        await seedCatalogue(dataSource);
        ({ user: customer } = await createUser(dataSource));
      });

      it.each([
        ['photobooth-event', 'classic', 2_800_000],
        ['photobooth-event', 'moderate', 3_500_000],
        ['photobooth-event', 'ultimate', 4_000_000],
        ['videobooth-360', 'classic', 2_800_000],
        ['videobooth-360', 'moderate', 3_500_000],
        ['videobooth-360', 'ultimate', 4_000_000],
        ['ipadbooth-event', 'classic', 1_800_000],
        ['ipadbooth-event', 'moderate', 2_100_000],
        ['ipadbooth-event', 'ultimate', 2_500_000],
      ])('%s, %s: Rp %i', async (service, tier, price) => {
        const response = await quote(service, tier).expect(200);

        expect(response.body.total).toBe(price);
      });

      it('adds every add-on at its own price, to the most the top tier allows', async () => {
        // 4.000.000 + projector 700.000 + (4 extra hours + 4 keychains + 4 magnets) x 500.000
        const response = await quote('photobooth-event', 'ultimate', [
          { code: 'projector', qty: 1 },
          { code: 'extra-hour', qty: 4 },
          { code: 'keychain', qty: 4 },
          { code: 'magnet', qty: 4 },
        ]).expect(200);

        expect(response.body.total).toBe(10_700_000);
      });

      it.each([
        [
          'extra hours on a package that is not the top tier',
          'photobooth-event',
          'moderate',
          [{ code: 'extra-hour', qty: 1 }],
          'ADDON_NEEDS_TOP_TIER',
        ],
        [
          'more extra hours than the package has hours',
          'photobooth-event',
          'ultimate',
          [{ code: 'extra-hour', qty: 5 }],
          'ADDON_QTY_EXCEEDED',
        ],
        [
          'more keychains than the package has hours',
          'ipadbooth-event',
          'classic',
          [{ code: 'keychain', qty: 3 }],
          'ADDON_QTY_EXCEEDED',
        ],
        [
          'two projectors',
          'photobooth-event',
          'classic',
          [{ code: 'projector', qty: 2 }],
          'ADDON_QTY_EXCEEDED',
        ],
        [
          'a projector on the 360 booth',
          'videobooth-360',
          'classic',
          [{ code: 'projector', qty: 1 }],
          'ADDON_NOT_ALLOWED',
        ],
        [
          'a magnet on the 360 booth',
          'videobooth-360',
          'classic',
          [{ code: 'magnet', qty: 1 }],
          'ADDON_NOT_ALLOWED',
        ],
      ])('refuses %s', async (_name, service, tier, addons, code) => {
        const response = await quote(service, tier, addons).expect(422);

        expect(response.body.code).toBe(code);
      });
    });
  });

  describe('the cities', () => {
    const publicGet = (path: string) =>
      request(app.getHttpServer()).get(`${API}${path}`);

    async function idOf(slug: string): Promise<string> {
      const [row] = await dataSource.query<{ id: string }[]>(
        'SELECT id FROM locations WHERE slug = $1',
        [slug],
      );
      return row.id;
    }

    it('creates three cities, with Surabaya able to run two events a day and the others one', async () => {
      const result = await seedLocations(dataSource);

      expect(result).toEqual({
        locations: 3,
        closedDates: 3 * SEED_CLOSED_DATES.length,
      });
      const cities = await dataSource.query(
        'SELECT slug, daily_capacity FROM locations ORDER BY sort_order',
      );
      expect(cities).toEqual([
        { slug: 'surabaya', daily_capacity: 2 },
        { slug: 'sidoarjo', daily_capacity: 1 },
        { slug: 'malang', daily_capacity: 1 },
      ]);
      expect(SEED_LOCATIONS).toHaveLength(3);
    });

    it('gives visitors a list of cities and a calendar in which the closed days are full', async () => {
      clock.set('2026-11-03T05:00:00Z');
      await seedLocations(dataSource);

      const cities = await publicGet('/locations').expect(200);
      expect(cities.body.map((c: { slug: string }) => c.slug)).toEqual([
        'surabaya',
        'sidoarjo',
        'malang',
      ]);

      for (const city of cities.body as { id: string }[]) {
        const days = (
          await publicGet(
            `/locations/${city.id}/availability?month=2026-12`,
          ).expect(200)
        ).body as { date: string; state: string }[];
        expect(days.find((d) => d.date === '2026-12-25')?.state).toBe('full');
        expect(days.find((d) => d.date === '2026-12-24')?.state).toBe(
          'available',
        );
        expect(days.filter((d) => d.state === 'full')).toHaveLength(1);
      }
    });

    it('can run again without changing anything', async () => {
      await seedLocations(dataSource);

      const again = await seedLocations(dataSource);

      expect(again).toEqual({ locations: 0, closedDates: 0 });
      const [{ cities, days }] = await dataSource.query(
        `SELECT (SELECT count(*)::int FROM locations) AS cities,
                (SELECT count(*)::int FROM availability_slots) AS days`,
      );
      expect(cities).toBe(3);
      expect(days).toBe(3 * SEED_CLOSED_DATES.length);
    });

    it('never overwrites what an admin has changed, nor closes again a day that was opened', async () => {
      await seedLocations(dataSource);
      await dataSource.query(
        `UPDATE locations SET name = 'Surabaya Raya', daily_capacity = 4 WHERE slug = 'surabaya'`,
      );
      await dataSource.query(
        `UPDATE locations SET is_active = false WHERE slug = 'malang'`,
      );
      // An admin opens Christmas in Surabaya and closes another day.
      await dataSource.query(
        `DELETE FROM availability_slots WHERE date = '2026-12-25' AND location_id = $1`,
        [await idOf('surabaya')],
      );
      await dataSource.query(
        `INSERT INTO availability_slots (location_id, date, is_blocked, note) VALUES ($1, '2026-12-30', true, 'Acara keluarga')`,
        [await idOf('surabaya')],
      );

      await seedLocations(dataSource);

      const [surabaya] = await dataSource.query(
        `SELECT name, daily_capacity FROM locations WHERE slug = 'surabaya'`,
      );
      expect(surabaya).toEqual({ name: 'Surabaya Raya', daily_capacity: 4 });
      const [malang] = await dataSource.query(
        `SELECT is_active FROM locations WHERE slug = 'malang'`,
      );
      expect(malang.is_active).toBe(false);
      const surabayaDays = await dataSource.query(
        `SELECT date::text AS date FROM availability_slots WHERE location_id = $1 ORDER BY date`,
        [await idOf('surabaya')],
      );
      expect(surabayaDays).toEqual([
        { date: '2026-12-30' },
        { date: '2027-01-01' },
      ]);
    });

    it('brings back a city that was deleted, with its closed days, and only that one', async () => {
      await seedLocations(dataSource);
      await dataSource.query(`DELETE FROM locations WHERE slug = 'malang'`);

      const result = await seedLocations(dataSource);

      expect(result).toEqual({
        locations: 1,
        closedDates: SEED_CLOSED_DATES.length,
      });
    });
  });
});
