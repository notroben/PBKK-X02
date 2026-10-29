import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { API } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import {
  createAddon,
  createPackage,
  createService,
  offerAddon,
} from './helpers/factories';
import { createTestApp } from './helpers/test-app';

interface PackageResult {
  id: string;
  code: string;
  label: string;
  durationHours: number;
  price: number;
  isTopTier: boolean;
  service: { slug: string; name: string };
}

interface Page<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('Catalogue: what a visitor can browse (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let resetThrottle: () => void;

  const get = (path: string) =>
    request(app.getHttpServer()).get(`${API}${path}`);

  const searchLabels = async (query: string): Promise<string[]> => {
    const { body } = await get(`/packages${query}`).expect(200);
    return (body as Page<PackageResult>).data.map((item) => item.label);
  };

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

  describe('GET /services', () => {
    it('lists the active services in the order the admin chose, and no others', async () => {
      await createService(dataSource, {
        slug: 'second',
        name: 'Second',
        sortOrder: 20,
      });
      await createService(dataSource, {
        slug: 'first',
        name: 'First',
        sortOrder: 10,
      });
      await createService(dataSource, {
        slug: 'off',
        name: 'Off',
        isActive: false,
      });

      const { body } = await get('/services').expect(200);

      expect((body as Page<{ slug: string }>).data.map((s) => s.slug)).toEqual([
        'first',
        'second',
      ]);
    });

    it('breaks a tie in sort order by name', async () => {
      await createService(dataSource, {
        slug: 'b',
        name: 'Bravo',
        sortOrder: 5,
      });
      await createService(dataSource, {
        slug: 'a',
        name: 'Alpha',
        sortOrder: 5,
      });

      const { body } = await get('/services').expect(200);

      expect((body as Page<{ slug: string }>).data.map((s) => s.slug)).toEqual([
        'a',
        'b',
      ]);
    });

    it('shows a card’s worth of each service and nothing the admin keeps to themselves', async () => {
      await createService(dataSource, {
        slug: 'photobooth',
        name: 'Photobooth',
        tagline: 'Cetak foto instan',
        description: 'A long text only the detail page needs.',
        sortOrder: 7,
      });

      const { body } = await get('/services').expect(200);

      expect((body as Page<object>).data[0]).toEqual({
        id: expect.any(String),
        slug: 'photobooth',
        name: 'Photobooth',
        tagline: 'Cetak foto instan',
        startingPrice: null,
        packageCount: 0,
      });
    });

    it('gives each service its cheapest active price and counts only its active packages', async () => {
      const service = await createService(dataSource);
      await createPackage(dataSource, service, { price: 3_000_000 });
      await createPackage(dataSource, service, { price: 1_000_000 });
      await createPackage(dataSource, service, {
        price: 500_000,
        isActive: false,
      });
      const empty = await createService(dataSource, { sortOrder: 99 });

      const { body } = await get('/services').expect(200);

      const [first, second] = (
        body as Page<{
          id: string;
          startingPrice: number | null;
          packageCount: number;
        }>
      ).data;
      expect(first).toMatchObject({
        id: service.id,
        startingPrice: 1_000_000,
        packageCount: 2,
      });
      expect(second).toMatchObject({
        id: empty.id,
        startingPrice: null,
        packageCount: 0,
      });
    });

    it('sends prices as numbers, not as the strings PostgreSQL uses for big integers', async () => {
      const service = await createService(dataSource);
      await createPackage(dataSource, service, { price: 1_500_000 });

      const { body } = await get('/services').expect(200);

      expect(
        (body as Page<{ startingPrice: unknown }>).data[0].startingPrice,
      ).toBe(1_500_000);
    });

    it('is paged', async () => {
      for (let i = 1; i <= 3; i++)
        await createService(dataSource, { sortOrder: i });

      const first = await get('/services?limit=2').expect(200);
      const second = await get('/services?limit=2&page=2').expect(200);

      expect(first.body.meta).toEqual({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      expect(first.body.data).toHaveLength(2);
      expect(second.body.meta).toEqual({
        page: 2,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      expect(second.body.data).toHaveLength(1);
    });

    it('answers an empty catalogue with an empty page, not an error', async () => {
      const { body } = await get('/services').expect(200);

      expect(body).toEqual({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });
    });
  });

  describe('GET /services/:slug', () => {
    it('returns the service with its active packages and the add-ons it offers', async () => {
      const service = await createService(dataSource, {
        slug: 'photobooth',
        name: 'Photobooth',
        tagline: 'Cetak foto instan',
        description: 'Satu\n\nDua',
      });
      await createPackage(dataSource, service, {
        code: 'plus',
        label: 'Plus',
        durationHours: 3,
        price: 1_950_000,
        sortOrder: 20,
      });
      await createPackage(dataSource, service, {
        code: 'basic',
        label: 'Basic',
        durationHours: 2,
        price: 1_400_000,
        sortOrder: 10,
      });
      await createPackage(dataSource, service, {
        code: 'premium',
        label: 'Premium',
        durationHours: 4,
        price: 2_650_000,
        isTopTier: true,
        sortOrder: 30,
      });
      const hour = await createAddon(dataSource, {
        code: 'extra-hour',
        label: 'Tambah durasi',
        price: 350_000,
        unit: 'jam',
        maxQty: 4,
        capByDuration: true,
      });
      const backdrop = await createAddon(dataSource, {
        code: 'backdrop',
        label: 'Backdrop',
        price: 400_000,
        unit: 'set',
        maxQty: null,
      });
      await offerAddon(dataSource, service, hour);
      await offerAddon(dataSource, service, backdrop, {
        requiresTopTier: true,
      });

      const { body } = await get('/services/photobooth').expect(200);

      expect(body).toEqual({
        id: service.id,
        slug: 'photobooth',
        name: 'Photobooth',
        tagline: 'Cetak foto instan',
        description: 'Satu\n\nDua',
        packages: [
          {
            id: expect.any(String),
            code: 'basic',
            label: 'Basic',
            durationHours: 2,
            price: 1_400_000,
            isTopTier: false,
          },
          {
            id: expect.any(String),
            code: 'plus',
            label: 'Plus',
            durationHours: 3,
            price: 1_950_000,
            isTopTier: false,
          },
          {
            id: expect.any(String),
            code: 'premium',
            label: 'Premium',
            durationHours: 4,
            price: 2_650_000,
            isTopTier: true,
          },
        ],
        addons: [
          // By label, and with the limits an order will be checked against.
          {
            code: 'backdrop',
            label: 'Backdrop',
            price: 400_000,
            unit: 'set',
            maxQty: null,
            capByDuration: false,
            requiresTopTier: true,
          },
          {
            code: 'extra-hour',
            label: 'Tambah durasi',
            price: 350_000,
            unit: 'jam',
            maxQty: 4,
            capByDuration: true,
            requiresTopTier: false,
          },
        ],
      });
    });

    it('leaves out inactive packages', async () => {
      const service = await createService(dataSource, { slug: 'photobooth' });
      await createPackage(dataSource, service, {
        code: 'on',
        price: 1_000_000,
      });
      await createPackage(dataSource, service, {
        code: 'off',
        price: 900_000,
        isActive: false,
      });

      const { body } = await get('/services/photobooth').expect(200);

      expect(
        (body as { packages: { code: string }[] }).packages.map((p) => p.code),
      ).toEqual(['on']);
    });

    it('offers an add-on only when the service switched it on and the add-on itself is active', async () => {
      const service = await createService(dataSource, { slug: 'photobooth' });
      const other = await createService(dataSource);
      const offered = await createAddon(dataSource, { code: 'offered' });
      const switchedOff = await createAddon(dataSource, {
        code: 'switched-off',
      });
      const inactive = await createAddon(dataSource, {
        code: 'inactive',
        isActive: false,
      });
      const elsewhere = await createAddon(dataSource, { code: 'elsewhere' });
      await offerAddon(dataSource, service, offered);
      await offerAddon(dataSource, service, switchedOff, { isEnabled: false });
      await offerAddon(dataSource, service, inactive);
      await offerAddon(dataSource, other, elsewhere);

      const { body } = await get('/services/photobooth').expect(200);

      expect(
        (body as { addons: { code: string }[] }).addons.map((a) => a.code),
      ).toEqual(['offered']);
    });

    it('does not reveal whether a service exists but is switched off', async () => {
      await createService(dataSource, { slug: 'hidden', isActive: false });

      const missing = await get('/services/never-existed').expect(404);
      const hidden = await get('/services/hidden').expect(404);

      expect(hidden.body).toMatchObject({
        statusCode: 404,
        code: 'SERVICE_NOT_FOUND',
      });
      expect({ ...hidden.body, path: '', timestamp: '' }).toEqual({
        ...missing.body,
        path: '',
        timestamp: '',
      });
    });

    it('answers a slug that is nonsense with a plain 404 as well', async () => {
      await get('/services/%3Cscript%3E').expect(404);
      await get(`/services/${'a'.repeat(500)}`).expect(404);
    });
  });

  describe('GET /packages', () => {
    // Five packages in two services, plus things that must never appear: an inactive package and a
    // package of an inactive service. Created in the order the `newest` sort expects.
    beforeEach(async () => {
      const photobooth = await createService(dataSource, {
        slug: 'photobooth-klasik',
        name: 'Photobooth Klasik',
        tagline: 'Cetak foto instan',
        sortOrder: 10,
      });
      const video = await createService(dataSource, {
        slug: 'video-booth-360',
        name: 'Video Booth 360',
        tagline: 'Rekam momen dari semua sisi',
        sortOrder: 20,
      });
      const hidden = await createService(dataSource, {
        slug: 'hidden',
        name: 'Hidden Booth',
        isActive: false,
      });
      await createPackage(dataSource, photobooth, {
        code: 'basic',
        label: 'Basic 2 Jam',
        durationHours: 2,
        price: 1_400_000,
        sortOrder: 10,
      });
      await createPackage(dataSource, photobooth, {
        code: 'plus',
        label: 'Plus 3 Jam',
        durationHours: 3,
        price: 1_950_000,
        sortOrder: 20,
      });
      await createPackage(dataSource, photobooth, {
        code: 'premium',
        label: 'Premium 4 Jam',
        durationHours: 4,
        price: 2_650_000,
        isTopTier: true,
        sortOrder: 30,
      });
      await createPackage(dataSource, photobooth, {
        code: 'old',
        label: 'Old 5 Jam',
        durationHours: 5,
        price: 5_000_000,
        isActive: false,
      });
      await createPackage(dataSource, video, {
        code: 'starter',
        label: 'Starter 1 Jam',
        durationHours: 1,
        price: 1_250_000,
        sortOrder: 10,
      });
      await createPackage(dataSource, video, {
        code: 'standard',
        label: 'Standard 2 Jam',
        durationHours: 2,
        price: 2_100_000,
        sortOrder: 20,
      });
      await createPackage(dataSource, hidden, {
        code: 'secret',
        label: 'Secret 2 Jam',
        durationHours: 2,
        price: 100_000,
      });
    });

    it('lists every active package of every active service, in the order the admin chose', async () => {
      expect(await searchLabels('')).toEqual([
        'Basic 2 Jam',
        'Plus 3 Jam',
        'Premium 4 Jam',
        'Starter 1 Jam',
        'Standard 2 Jam',
      ]);
    });

    it('tells which service each package belongs to, and sends only what a card needs', async () => {
      const { body } = await get('/packages?limit=1').expect(200);

      expect((body as Page<PackageResult>).data[0]).toEqual({
        id: expect.any(String),
        code: 'basic',
        label: 'Basic 2 Jam',
        durationHours: 2,
        price: 1_400_000,
        isTopTier: false,
        service: { slug: 'photobooth-klasik', name: 'Photobooth Klasik' },
      });
    });

    describe('search', () => {
      it('finds a word in the package name, ignoring case', async () => {
        expect(await searchLabels('?q=BASIC')).toEqual(['Basic 2 Jam']);
      });

      it('finds a word in the service name', async () => {
        expect(await searchLabels('?q=video')).toEqual([
          'Starter 1 Jam',
          'Standard 2 Jam',
        ]);
      });

      it('finds a word in the service tagline', async () => {
        expect(await searchLabels('?q=instan')).toEqual([
          'Basic 2 Jam',
          'Plus 3 Jam',
          'Premium 4 Jam',
        ]);
      });

      it('wants every word to be found, each wherever it appears', async () => {
        // "photobooth" is in the service name and "premium" in the package name.
        expect(await searchLabels('?q=photobooth%20premium')).toEqual([
          'Premium 4 Jam',
        ]);
        expect(await searchLabels('?q=premium%20video')).toEqual([]);
      });

      it('ignores extra spaces around and between words', async () => {
        expect(
          await searchLabels('?q=%20%20photobooth%20%20%20premium%20'),
        ).toEqual(['Premium 4 Jam']);
      });

      it('answers a search with no match with an empty page, not an error', async () => {
        const { body } = await get('/packages?q=zzz').expect(200);

        expect(body).toEqual({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        });
      });

      it('does not find anything in an inactive package or an inactive service', async () => {
        expect(await searchLabels('?q=secret')).toEqual([]);
        expect(await searchLabels('?q=old')).toEqual([]);
        expect(await searchLabels('?q=hidden')).toEqual([]);
      });

      it('treats % and _ as the characters they are, not as wildcards', async () => {
        const service = await createService(dataSource, { name: 'Wildcards' });
        await createPackage(dataSource, service, {
          label: 'Diskon 100% Paket',
        });
        await createPackage(dataSource, service, {
          label: 'Diskon 1000 Paket',
        });
        await createPackage(dataSource, service, { label: 'Paket A_B' });
        await createPackage(dataSource, service, { label: 'Paket AxB' });

        expect(await searchLabels('?q=100%25')).toEqual(['Diskon 100% Paket']);
        expect(await searchLabels('?q=a_b')).toEqual(['Paket A_B']);
        expect(await searchLabels('?q=%25')).toEqual(['Diskon 100% Paket']);
      });

      it('treats a backslash as the character it is', async () => {
        const service = await createService(dataSource, { name: 'Backslash' });
        await createPackage(dataSource, service, { label: 'Folder C:\\Foto' });

        expect(await searchLabels('?q=c:%5Cfoto')).toEqual(['Folder C:\\Foto']);
      });

      it('cannot be used to run SQL', async () => {
        const attempts = [
          "'; DROP TABLE packages; --",
          "' OR '1'='1",
          '" OR 1=1 --',
          "%' OR service.is_active = false OR '%'='",
        ];

        for (const attempt of attempts) {
          const { body } = await get(
            `/packages?q=${encodeURIComponent(attempt)}`,
          ).expect(200);
          expect((body as Page<PackageResult>).data).toEqual([]);
        }
        const [{ count }] = await dataSource.query(
          'SELECT count(*)::int AS count FROM packages',
        );
        expect(count).toBe(7);
      });

      it('refuses a search longer than 100 characters', async () => {
        const { body } = await get(`/packages?q=${'a'.repeat(101)}`).expect(
          400,
        );

        expect(body).toMatchObject({
          code: 'VALIDATION_FAILED',
          details: [{ field: 'q', code: 'MAX_LENGTH' }],
        });
      });

      it('looks at no more than the first five words', async () => {
        // The sixth word matches nothing, but is never looked at.
        expect(
          await searchLabels(
            '?q=photobooth%20klasik%20cetak%20foto%20instan%20zzz',
          ),
        ).toEqual(['Basic 2 Jam', 'Plus 3 Jam', 'Premium 4 Jam']);
      });
    });

    describe('filters', () => {
      it('keeps the packages of one service', async () => {
        expect(await searchLabels('?service=video-booth-360')).toEqual([
          'Starter 1 Jam',
          'Standard 2 Jam',
        ]);
      });

      it('finds nothing for a service that does not exist or is switched off', async () => {
        expect(await searchLabels('?service=nope')).toEqual([]);
        expect(await searchLabels('?service=hidden')).toEqual([]);
      });

      it('includes the price limits themselves', async () => {
        expect(await searchLabels('?priceMin=1950000&sort=price')).toEqual([
          'Plus 3 Jam',
          'Standard 2 Jam',
          'Premium 4 Jam',
        ]);
        expect(await searchLabels('?priceMax=1400000&sort=price')).toEqual([
          'Starter 1 Jam',
          'Basic 2 Jam',
        ]);
        expect(
          await searchLabels('?priceMin=1400000&priceMax=1400000'),
        ).toEqual(['Basic 2 Jam']);
      });

      it('keeps the packages of an exact duration', async () => {
        expect(await searchLabels('?hours=2')).toEqual([
          'Basic 2 Jam',
          'Standard 2 Jam',
        ]);
      });

      it('combines every filter: a package must pass all of them', async () => {
        expect(
          await searchLabels(
            '?q=jam&service=photobooth-klasik&priceMin=1500000&hours=3',
          ),
        ).toEqual(['Plus 3 Jam']);
        expect(await searchLabels('?service=video-booth-360&hours=3')).toEqual(
          [],
        );
      });

      it('refuses a price range that runs backwards', async () => {
        const { body } = await get(
          '/packages?priceMin=2000000&priceMax=1000000',
        ).expect(400);

        expect(body).toMatchObject({ code: 'INVALID_PRICE_RANGE' });
      });
    });

    describe('sorting', () => {
      it.each([
        [
          'price',
          [
            'Starter 1 Jam',
            'Basic 2 Jam',
            'Plus 3 Jam',
            'Standard 2 Jam',
            'Premium 4 Jam',
          ],
        ],
        [
          '-price',
          [
            'Premium 4 Jam',
            'Standard 2 Jam',
            'Plus 3 Jam',
            'Basic 2 Jam',
            'Starter 1 Jam',
          ],
        ],
        [
          'name',
          [
            'Basic 2 Jam',
            'Plus 3 Jam',
            'Premium 4 Jam',
            'Standard 2 Jam',
            'Starter 1 Jam',
          ],
        ],
        // The package created last comes first.
        [
          'newest',
          [
            'Standard 2 Jam',
            'Starter 1 Jam',
            'Premium 4 Jam',
            'Plus 3 Jam',
            'Basic 2 Jam',
          ],
        ],
      ])('by %s', async (sort, expected) => {
        expect(await searchLabels(`?sort=${sort}`)).toEqual(expected);
      });

      it('refuses a sort it does not know', async () => {
        const { body } = await get('/packages?sort=cheapest').expect(400);

        expect(body).toMatchObject({
          code: 'VALIDATION_FAILED',
          details: [{ field: 'sort', code: 'IS_IN' }],
        });
      });

      it('sorts before it pages, so a page is a slice of the sorted whole', async () => {
        expect(await searchLabels('?sort=-price&limit=2&page=2')).toEqual([
          'Plus 3 Jam',
          'Basic 2 Jam',
        ]);
      });
    });

    describe('paging', () => {
      it('describes where the page sits in the whole result', async () => {
        const { body } = await get('/packages?limit=2&page=2').expect(200);

        expect((body as Page<PackageResult>).meta).toEqual({
          page: 2,
          limit: 2,
          total: 5,
          totalPages: 3,
        });
        expect((body as Page<PackageResult>).data.map((p) => p.label)).toEqual([
          'Premium 4 Jam',
          'Starter 1 Jam',
        ]);
      });

      it('counts the packages that match the filters, not all of them', async () => {
        const { body } = await get(
          '/packages?service=video-booth-360&limit=1',
        ).expect(200);

        expect((body as Page<PackageResult>).meta).toEqual({
          page: 1,
          limit: 1,
          total: 2,
          totalPages: 2,
        });
      });

      it('answers a page past the end with an empty page that still says how big the whole is', async () => {
        const { body } = await get('/packages?limit=2&page=9').expect(200);

        expect(body).toEqual({
          data: [],
          meta: { page: 9, limit: 2, total: 5, totalPages: 3 },
        });
      });

      it('shows every package exactly once across the pages, even when many look alike', async () => {
        await resetDatabase(dataSource);
        const service = await createService(dataSource);
        // Seven packages with the same name, price and order: only their ids tell them apart.
        const ids = new Set<string>();
        for (let i = 0; i < 7; i++) {
          const pkg = await createPackage(dataSource, service, {
            label: 'Kembar',
            price: 1_000_000,
            sortOrder: 1,
          });
          ids.add(pkg.id);
        }

        for (const sort of ['', 'sort=price&', 'sort=name&']) {
          const seen: string[] = [];
          for (let page = 1; page <= 3; page++) {
            const { body } = await get(
              `/packages?${sort}limit=3&page=${page}`,
            ).expect(200);
            seen.push(...(body as Page<PackageResult>).data.map((p) => p.id));
          }
          expect(seen).toHaveLength(7);
          expect(new Set(seen)).toEqual(ids);
        }
      });

      it('sends prices as numbers', async () => {
        const { body } = await get('/packages').expect(200);

        for (const item of (body as Page<PackageResult>).data) {
          expect(typeof item.price).toBe('number');
        }
      });
    });

    describe('bad query strings', () => {
      it.each([
        ['page=0', 'page', 'MIN'],
        ['page=-1', 'page', 'MIN'],
        ['page=10001', 'page', 'MAX'],
        ['page=1000000000000000000000', 'page', 'MAX'],
        ['page=abc', 'page', 'IS_INT'],
        ['page=1.5', 'page', 'IS_INT'],
        ['limit=0', 'limit', 'MIN'],
        ['limit=101', 'limit', 'MAX'],
        ['limit=abc', 'limit', 'IS_INT'],
        ['priceMin=-1', 'priceMin', 'MIN'],
        ['priceMin=abc', 'priceMin', 'IS_INT'],
        ['priceMin=1.5', 'priceMin', 'IS_INT'],
        ['priceMax=1000000001', 'priceMax', 'MAX'],
        ['hours=0', 'hours', 'MIN'],
        ['hours=25', 'hours', 'MAX'],
        ['hours=two', 'hours', 'IS_INT'],
        ['colour=red', 'colour', 'UNKNOWN_FIELD'],
        ['q=a&q=b', 'q', 'IS_STRING'],
      ])('refuses ?%s', async (query, field, code) => {
        const { body } = await get(`/packages?${query}`).expect(400);

        expect(body).toMatchObject({ code: 'VALIDATION_FAILED' });
        expect(body.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field, code })]),
        );
      });

      it('refuses unknown query parameters on the other list too', async () => {
        const { body } = await get('/services?colour=red').expect(400);

        expect(body.details).toEqual([
          expect.objectContaining({ field: 'colour', code: 'UNKNOWN_FIELD' }),
        ]);
      });
    });

    it('needs no account, and does not mind one', async () => {
      await get('/packages').expect(200);
      await get('/packages')
        .set('Authorization', 'Bearer not-a-real-token')
        .expect(200);
    });
  });
});
