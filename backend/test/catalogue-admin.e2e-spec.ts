import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { UserRole } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import {
  createAddon,
  createPackage,
  createService,
  createUser,
  offerAddon,
} from './helpers/factories';
import { createTestApp } from './helpers/test-app';

interface Page<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface ServiceBody {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  packages: { id: string; code: string; isActive: boolean; price: number }[];
  addonRules: {
    addonId: string;
    code: string;
    isActive: boolean;
    isEnabled: boolean;
    requiresTopTier: boolean;
  }[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Catalogue: what an admin can change (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let resetThrottle: () => void;
  let admin: string; // the Authorization header of an admin

  const http = () => request(app.getHttpServer());
  const asAdmin = {
    get: (path: string) =>
      http().get(`${API}${path}`).set('Authorization', admin),
    post: (path: string) =>
      http().post(`${API}${path}`).set('Authorization', admin),
    put: (path: string) =>
      http().put(`${API}${path}`).set('Authorization', admin),
    patch: (path: string) =>
      http().patch(`${API}${path}`).set('Authorization', admin),
    delete: (path: string) =>
      http().delete(`${API}${path}`).set('Authorization', admin),
  };
  const publicGet = (path: string) => http().get(`${API}${path}`);

  const count = async (table: string): Promise<number> => {
    const [{ n }] = await dataSource.query(
      `SELECT count(*)::int AS n FROM ${table}`,
    );
    return n as number;
  };

  const newService = (overrides: object = {}) => ({
    slug: 'photobooth-klasik',
    name: 'Photobooth Klasik',
    ...overrides,
  });

  const newPackage = (serviceId: string, overrides: object = {}) => ({
    serviceId,
    code: 'basic',
    label: 'Basic 2 Jam',
    durationHours: 2,
    price: 1_400_000,
    ...overrides,
  });

  const newAddon = (overrides: object = {}) => ({
    code: 'extra-hour',
    label: 'Tambah durasi',
    price: 350_000,
    unit: 'jam',
    ...overrides,
  });

  beforeAll(async () => {
    ({ app, dataSource, resetThrottle } = await createTestApp());
  });

  beforeEach(async () => {
    resetThrottle();
    await resetDatabase(dataSource);
    const { user } = await createUser(dataSource, { role: UserRole.Admin });
    admin = bearer(accessTokenFor(app, user));
  });

  afterAll(async () => {
    await app.close();
  });

  describe('who may do it', () => {
    // The sweep in access-control.e2e-spec.ts proves every /admin route refuses the wrong caller. These
    // show the other half: a refused request changes nothing.
    it('lets nobody but an admin create, change or delete anything', async () => {
      const service = await createService(dataSource, { name: 'Original' });
      const pkg = await createPackage(dataSource, service, {
        price: 1_000_000,
      });
      const addon = await createAddon(dataSource);
      const customer = bearer(
        accessTokenFor(app, (await createUser(dataSource)).user),
      );
      const operator = bearer(
        accessTokenFor(
          app,
          (await createUser(dataSource, { role: UserRole.Operator })).user,
        ),
      );

      for (const [authorization, status] of [
        [undefined, 401],
        [customer, 403],
        [operator, 403],
      ] as const) {
        const send = (
          method: 'post' | 'patch' | 'delete' | 'put',
          path: string,
          body?: object,
        ) => {
          const test = http()[method](`${API}${path}`);
          return (
            authorization ? test.set('Authorization', authorization) : test
          ).send(body);
        };

        await send('post', '/admin/services', newService()).expect(status);
        await send('patch', `/admin/services/${service.id}`, {
          name: 'Hacked',
        }).expect(status);
        await send('delete', `/admin/services/${service.id}`).expect(status);
        await send('put', `/admin/services/${service.id}/addons`, {
          rules: [],
        }).expect(status);
        await send(
          'post',
          '/admin/packages',
          newPackage(service.id, { code: 'new' }),
        ).expect(status);
        await send('patch', `/admin/packages/${pkg.id}`, { price: 1 }).expect(
          status,
        );
        await send('delete', `/admin/packages/${pkg.id}`).expect(status);
        await send('post', '/admin/addons', newAddon({ code: 'new' })).expect(
          status,
        );
        await send('patch', `/admin/addons/${addon.id}`, { price: 1 }).expect(
          status,
        );
        await send('delete', `/admin/addons/${addon.id}`).expect(status);
      }

      expect(await count('services')).toBe(1);
      expect(await count('packages')).toBe(1);
      expect(await count('addons')).toBe(1);
      const [row] = await dataSource.query(
        `SELECT s.name, p.price::int AS price FROM services s JOIN packages p ON p.service_id = s.id`,
      );
      expect(row).toEqual({ name: 'Original', price: 1_000_000 });
    });

    it('keeps the admin reads away from everyone else too, because they show switched-off things', async () => {
      const customer = bearer(
        accessTokenFor(app, (await createUser(dataSource)).user),
      );
      const service = await createService(dataSource);

      for (const path of [
        '/admin/services',
        `/admin/services/${service.id}`,
        '/admin/addons',
      ]) {
        await http().get(`${API}${path}`).expect(401);
        await http()
          .get(`${API}${path}`)
          .set('Authorization', customer)
          .expect(403);
      }
    });
  });

  describe('services', () => {
    describe('creating', () => {
      it('creates a service with the defaults, and shows it to visitors straight away', async () => {
        const { body } = await asAdmin
          .post('/admin/services')
          .send(newService())
          .expect(201);

        expect(body).toEqual({
          id: expect.any(String),
          slug: 'photobooth-klasik',
          name: 'Photobooth Klasik',
          tagline: '',
          description: '',
          sortOrder: 0,
          isActive: true,
          packages: [],
          addonRules: [],
        });
        await publicGet('/services/photobooth-klasik').expect(200);
      });

      it('keeps what it was given', async () => {
        const { body } = await asAdmin
          .post('/admin/services')
          .send(
            newService({
              tagline: 'Cetak foto instan',
              description: 'Satu\n\nDua',
              sortOrder: 30,
              isActive: false,
            }),
          )
          .expect(201);

        expect(body).toMatchObject({
          tagline: 'Cetak foto instan',
          description: 'Satu\n\nDua',
          sortOrder: 30,
          isActive: false,
        });
        await publicGet('/services/photobooth-klasik').expect(404);
      });

      it('lists every add-on there is among the rules, none of them offered yet', async () => {
        const addon = await createAddon(dataSource, {
          code: 'extra-hour',
          isActive: false,
        });

        const { body } = await asAdmin
          .post('/admin/services')
          .send(newService())
          .expect(201);

        expect((body as ServiceBody).addonRules).toEqual([
          expect.objectContaining({
            addonId: addon.id,
            code: 'extra-hour',
            isActive: false,
            isEnabled: false,
            requiresTopTier: false,
          }),
        ]);
      });

      it('cleans the text it is given', async () => {
        const { body } = await asAdmin
          .post('/admin/services')
          .send(
            newService({
              name: '  Photobooth \u0000  Klasik\t',
              tagline: ' Cetak\nfoto ',
              description: 'Satu\r\n\r\n\r\n\r\nDua   \n  Tiga\u0007',
            }),
          )
          .expect(201);

        expect(body).toMatchObject({
          name: 'Photobooth Klasik',
          tagline: 'Cetak foto',
          description: 'Satu\n\nDua\n  Tiga',
        });
      });

      it('keeps HTML as the text it is: nothing runs it, and the web app escapes it', async () => {
        const { body } = await asAdmin
          .post('/admin/services')
          .send(newService({ name: '<img src=x onerror=alert(1)>' }))
          .expect(201);

        expect(body.name).toBe('<img src=x onerror=alert(1)>');
      });

      it('answers 409 SLUG_TAKEN when the slug is in use, and creates nothing', async () => {
        await createService(dataSource, { slug: 'photobooth-klasik' });

        const { body } = await asAdmin
          .post('/admin/services')
          .send(newService())
          .expect(409);

        expect(body).toMatchObject({ code: 'SLUG_TAKEN' });
        expect(await count('services')).toBe(1);
      });

      it('lets only one of two simultaneous requests have the slug', async () => {
        const results = await Promise.all(
          Array.from({ length: 5 }, () =>
            asAdmin.post('/admin/services').send(newService()),
          ),
        );

        expect(results.map((r) => r.status).sort()).toEqual([
          201, 409, 409, 409, 409,
        ]);
        expect(await count('services')).toBe(1);
      });

      it('explains every missing field', async () => {
        const { body } = await asAdmin
          .post('/admin/services')
          .send({})
          .expect(400);

        expect(body).toMatchObject({ code: 'VALIDATION_FAILED' });
        const fields = (body.details as { field: string }[]).map(
          (d) => d.field,
        );
        expect(new Set(fields)).toEqual(new Set(['slug', 'name']));
      });

      it.each([
        ['slug', 'Photobooth', 'INVALID_SLUG'],
        ['slug', 'photo booth', 'INVALID_SLUG'],
        ['slug', '../admin', 'INVALID_SLUG'],
        ['slug', '', 'INVALID_SLUG'],
        ['slug', 'a'.repeat(61), 'MAX_LENGTH'],
        ['slug', 42, 'INVALID_SLUG'],
        ['name', 'A', 'MIN_LENGTH'],
        ['name', ' ', 'MIN_LENGTH'],
        ['name', 'a'.repeat(81), 'MAX_LENGTH'],
        ['name', 42, 'IS_STRING'],
        ['tagline', 'a'.repeat(161), 'MAX_LENGTH'],
        ['description', 'a'.repeat(4001), 'MAX_LENGTH'],
        ['sortOrder', -1, 'MIN'],
        ['sortOrder', 10_000, 'MAX'],
        ['sortOrder', 1.5, 'IS_INT'],
        ['sortOrder', '5', 'IS_INT'],
        ['isActive', 'yes', 'IS_BOOLEAN'],
        ['isActive', 1, 'IS_BOOLEAN'],
      ])('refuses %s = %p', async (field, value, code) => {
        const { body } = await asAdmin
          .post('/admin/services')
          .send(newService({ [field]: value }))
          .expect(400);

        expect(body.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field, code })]),
        );
        expect(await count('services')).toBe(0);
      });

      it.each(['tagline', 'description', 'sortOrder', 'isActive'])(
        'refuses null for %s instead of letting it fail in the database',
        async (field) => {
          const { body } = await asAdmin
            .post('/admin/services')
            .send(newService({ [field]: null }))
            .expect(400);

          expect(body).toMatchObject({ code: 'VALIDATION_FAILED' });
        },
      );

      it.each(['id', 'createdAt', 'updatedAt', 'price', 'packages', 'role'])(
        'refuses a request that tries to set %s',
        async (field) => {
          const { body } = await asAdmin
            .post('/admin/services')
            .send(newService({ [field]: 'x' }))
            .expect(400);

          expect(body.details).toEqual([
            expect.objectContaining({ field, code: 'UNKNOWN_FIELD' }),
          ]);
          expect(await count('services')).toBe(0);
        },
      );
    });

    describe('reading', () => {
      it('lists services switched off as well, with how many packages each has', async () => {
        const on = await createService(dataSource, {
          name: 'On',
          sortOrder: 1,
        });
        const off = await createService(dataSource, {
          name: 'Off',
          sortOrder: 2,
          isActive: false,
        });
        await createPackage(dataSource, on);
        await createPackage(dataSource, on, { isActive: false });

        const { body } = await asAdmin.get('/admin/services').expect(200);

        expect(body).toEqual({
          data: [
            expect.objectContaining({
              id: on.id,
              isActive: true,
              packageCount: 2,
            }),
            expect.objectContaining({
              id: off.id,
              isActive: false,
              packageCount: 0,
            }),
          ],
          meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
        });
      });

      it('searches the name and the slug, ignoring case', async () => {
        await createService(dataSource, {
          slug: 'photobooth-klasik',
          name: 'Klasik',
        });
        await createService(dataSource, { slug: 'gif-booth', name: 'GIF' });

        const byName = await asAdmin.get('/admin/services?q=KLAS').expect(200);
        const bySlug = await asAdmin.get('/admin/services?q=gif-b').expect(200);
        const none = await asAdmin.get('/admin/services?q=zzz').expect(200);

        expect(
          (byName.body as Page<{ slug: string }>).data.map((s) => s.slug),
        ).toEqual(['photobooth-klasik']);
        expect(
          (bySlug.body as Page<{ slug: string }>).data.map((s) => s.slug),
        ).toEqual(['gif-booth']);
        expect((none.body as Page<object>).data).toEqual([]);
      });

      it('treats % in a search as the character it is', async () => {
        await createService(dataSource, { name: 'Diskon 100%' });
        await createService(dataSource, { name: 'Diskon 1000' });

        const { body } = await asAdmin
          .get('/admin/services?q=100%25')
          .expect(200);

        expect(
          (body as Page<{ name: string }>).data.map((s) => s.name),
        ).toEqual(['Diskon 100%']);
      });

      it('is paged', async () => {
        for (let i = 1; i <= 3; i++)
          await createService(dataSource, { sortOrder: i });

        const { body } = await asAdmin
          .get('/admin/services?limit=2&page=2')
          .expect(200);

        expect((body as Page<object>).data).toHaveLength(1);
        expect((body as Page<object>).meta).toEqual({
          page: 2,
          limit: 2,
          total: 3,
          totalPages: 2,
        });
      });

      it('shows one service with all its packages, switched off ones too, and every add-on', async () => {
        const service = await createService(dataSource, {
          slug: 'photobooth-klasik',
          isActive: false,
        });
        const other = await createService(dataSource);
        const live = await createPackage(dataSource, service, {
          code: 'live',
          price: 2_000_000,
          sortOrder: 2,
        });
        const off = await createPackage(dataSource, service, {
          code: 'off',
          price: 1_000_000,
          sortOrder: 1,
          isActive: false,
        });
        await createPackage(dataSource, other, { code: 'not-mine' });
        const offered = await createAddon(dataSource, {
          code: 'a-offered',
          label: 'A',
        });
        const declined = await createAddon(dataSource, {
          code: 'b-declined',
          label: 'B',
        });
        const never = await createAddon(dataSource, {
          code: 'c-never',
          label: 'C',
          isActive: false,
        });
        await offerAddon(dataSource, service, offered, {
          requiresTopTier: true,
        });
        await offerAddon(dataSource, service, declined, { isEnabled: false });

        const { body } = await asAdmin
          .get(`/admin/services/${service.id}`)
          .expect(200);

        const detail = body as ServiceBody;
        expect(detail).toMatchObject({
          id: service.id,
          slug: 'photobooth-klasik',
          isActive: false,
        });
        expect(detail.packages.map((p) => [p.id, p.isActive])).toEqual([
          [off.id, false],
          [live.id, true],
        ]);
        expect(detail.addonRules).toEqual([
          expect.objectContaining({
            addonId: offered.id,
            isEnabled: true,
            requiresTopTier: true,
          }),
          expect.objectContaining({
            addonId: declined.id,
            isEnabled: false,
            requiresTopTier: false,
          }),
          expect.objectContaining({
            addonId: never.id,
            isActive: false,
            isEnabled: false,
            requiresTopTier: false,
          }),
        ]);
      });

      it('answers 404 for a service that does not exist and 400 for an id that is not one', async () => {
        const missing = await asAdmin
          .get('/admin/services/00000000-0000-4000-8000-000000000000')
          .expect(404);
        await asAdmin.get('/admin/services/not-a-uuid').expect(400);

        expect(missing.body).toMatchObject({ code: 'SERVICE_NOT_FOUND' });
      });
    });

    describe('changing', () => {
      it('changes only the fields that are sent', async () => {
        const service = await createService(dataSource, {
          slug: 'photobooth-klasik',
          name: 'Original',
          tagline: 'Keep me',
          description: 'And me',
          sortOrder: 7,
        });

        const { body } = await asAdmin
          .patch(`/admin/services/${service.id}`)
          .send({ name: 'Renamed' })
          .expect(200);

        expect(body).toMatchObject({
          slug: 'photobooth-klasik',
          name: 'Renamed',
          tagline: 'Keep me',
          description: 'And me',
          sortOrder: 7,
          isActive: true,
        });
      });

      it('changes nothing when nothing is sent', async () => {
        const service = await createService(dataSource, { name: 'Same' });

        const { body } = await asAdmin
          .patch(`/admin/services/${service.id}`)
          .send({})
          .expect(200);

        expect(body).toMatchObject({ id: service.id, name: 'Same' });
      });

      it('can empty a text field, which is not the same as leaving it out', async () => {
        const service = await createService(dataSource, {
          tagline: 'Gone soon',
        });

        const { body } = await asAdmin
          .patch(`/admin/services/${service.id}`)
          .send({ tagline: '' })
          .expect(200);

        expect(body.tagline).toBe('');
      });

      it('hides a service from visitors when it is switched off, and shows it again when it is switched on', async () => {
        const service = await createService(dataSource, {
          slug: 'photobooth-klasik',
        });
        await createPackage(dataSource, service, { label: 'Paket Rahasia' });
        await publicGet('/services/photobooth-klasik').expect(200);

        await asAdmin
          .patch(`/admin/services/${service.id}`)
          .send({ isActive: false })
          .expect(200);

        await publicGet('/services/photobooth-klasik').expect(404);
        expect((await publicGet('/services')).body.data).toEqual([]);
        expect((await publicGet('/packages?q=rahasia')).body.data).toEqual([]);

        await asAdmin
          .patch(`/admin/services/${service.id}`)
          .send({ isActive: true })
          .expect(200);

        await publicGet('/services/photobooth-klasik').expect(200);
        expect((await publicGet('/packages?q=rahasia')).body.data).toHaveLength(
          1,
        );
      });

      it('answers 409 SLUG_TAKEN for a slug another service has, but not for its own', async () => {
        await createService(dataSource, { slug: 'taken' });
        const service = await createService(dataSource, { slug: 'mine' });

        const clash = await asAdmin
          .patch(`/admin/services/${service.id}`)
          .send({ slug: 'taken' })
          .expect(409);
        await asAdmin
          .patch(`/admin/services/${service.id}`)
          .send({ slug: 'mine', name: 'Still fine' })
          .expect(200);

        expect(clash.body).toMatchObject({ code: 'SLUG_TAKEN' });
        const [{ slug }] = await dataSource.query(
          'SELECT slug FROM services WHERE id = $1',
          [service.id],
        );
        expect(slug).toBe('mine');
      });

      it('refuses null for a field that cannot be empty', async () => {
        const service = await createService(dataSource, { name: 'Original' });

        for (const field of [
          'slug',
          'name',
          'tagline',
          'description',
          'sortOrder',
          'isActive',
        ]) {
          await asAdmin
            .patch(`/admin/services/${service.id}`)
            .send({ [field]: null })
            .expect(400);
        }
        const [{ name }] = await dataSource.query(
          'SELECT name FROM services WHERE id = $1',
          [service.id],
        );
        expect(name).toBe('Original');
      });

      it('refuses fields the server decides', async () => {
        const service = await createService(dataSource);

        const { body } = await asAdmin
          .patch(`/admin/services/${service.id}`)
          .send({
            id: '00000000-0000-4000-8000-000000000000',
            createdAt: '2001-01-01',
          })
          .expect(400);

        expect(body.details).toEqual([
          expect.objectContaining({ field: 'id', code: 'UNKNOWN_FIELD' }),
          expect.objectContaining({
            field: 'createdAt',
            code: 'UNKNOWN_FIELD',
          }),
        ]);
      });

      it('answers 404 for a service that does not exist', async () => {
        await asAdmin
          .patch('/admin/services/00000000-0000-4000-8000-000000000000')
          .send({ name: 'Ghost' })
          .expect(404);
      });
    });

    describe('deleting', () => {
      it('deletes a service nothing depends on, and answers 404 the second time', async () => {
        const service = await createService(dataSource);

        await asAdmin.delete(`/admin/services/${service.id}`).expect(204);
        const again = await asAdmin
          .delete(`/admin/services/${service.id}`)
          .expect(404);

        expect(await count('services')).toBe(0);
        expect(again.body).toMatchObject({ code: 'SERVICE_NOT_FOUND' });
      });

      it('answers 409 IN_USE for a service that still has packages, and leaves everything as it was', async () => {
        const service = await createService(dataSource);
        await createPackage(dataSource, service);
        await createPackage(dataSource, service, { isActive: false });

        const { body } = await asAdmin
          .delete(`/admin/services/${service.id}`)
          .expect(409);

        expect(body).toMatchObject({
          code: 'IN_USE',
          details: { resource: 'service' },
        });
        expect(await count('services')).toBe(1);
        expect(await count('packages')).toBe(2);
      });

      it('can be deleted once its packages are gone', async () => {
        const service = await createService(dataSource);
        const pkg = await createPackage(dataSource, service);
        await asAdmin.delete(`/admin/services/${service.id}`).expect(409);

        await asAdmin.delete(`/admin/packages/${pkg.id}`).expect(204);
        await asAdmin.delete(`/admin/services/${service.id}`).expect(204);

        expect(await count('services')).toBe(0);
      });

      it('takes its add-on rules with it, but not the add-ons', async () => {
        const service = await createService(dataSource);
        const addon = await createAddon(dataSource);
        await offerAddon(dataSource, service, addon);

        await asAdmin.delete(`/admin/services/${service.id}`).expect(204);

        expect(await count('service_addons')).toBe(0);
        expect(await count('addons')).toBe(1);
      });

      it('answers 400 for an id that is not a UUID', async () => {
        await asAdmin.delete('/admin/services/1').expect(400);
      });
    });
  });

  describe('packages', () => {
    describe('creating', () => {
      it('creates a package with the defaults, and visitors see it at once', async () => {
        const service = await createService(dataSource, {
          slug: 'photobooth-klasik',
        });

        const { body } = await asAdmin
          .post('/admin/packages')
          .send(newPackage(service.id))
          .expect(201);

        expect(body).toEqual({
          id: expect.any(String),
          serviceId: service.id,
          code: 'basic',
          label: 'Basic 2 Jam',
          durationHours: 2,
          price: 1_400_000,
          isTopTier: false,
          isActive: true,
          sortOrder: 0,
        });
        const detail = await publicGet('/services/photobooth-klasik').expect(
          200,
        );
        expect(detail.body.packages).toEqual([
          expect.objectContaining({ code: 'basic', price: 1_400_000 }),
        ]);
      });

      it('keeps what it was given', async () => {
        const service = await createService(dataSource);

        const { body } = await asAdmin
          .post('/admin/packages')
          .send(
            newPackage(service.id, {
              isTopTier: true,
              isActive: false,
              sortOrder: 5,
            }),
          )
          .expect(201);

        expect(body).toMatchObject({
          isTopTier: true,
          isActive: false,
          sortOrder: 5,
        });
      });

      it('holds a price of a billion rupiah exactly, as a number', async () => {
        const service = await createService(dataSource);

        const { body } = await asAdmin
          .post('/admin/packages')
          .send(newPackage(service.id, { price: 1_000_000_000 }))
          .expect(201);
        const read = await asAdmin
          .get(`/admin/services/${service.id}`)
          .expect(200);

        expect(body.price).toBe(1_000_000_000);
        expect((read.body as ServiceBody).packages[0].price).toBe(
          1_000_000_000,
        );
      });

      it('accepts a free package', async () => {
        const service = await createService(dataSource);

        await asAdmin
          .post('/admin/packages')
          .send(newPackage(service.id, { price: 0 }))
          .expect(201);
      });

      it('answers 404 SERVICE_NOT_FOUND when the service does not exist', async () => {
        const { body } = await asAdmin
          .post('/admin/packages')
          .send(newPackage('00000000-0000-4000-8000-000000000000'))
          .expect(404);

        expect(body).toMatchObject({ code: 'SERVICE_NOT_FOUND' });
        expect(await count('packages')).toBe(0);
      });

      it('answers 409 PACKAGE_CODE_TAKEN for a code the service already has, but allows it in another service', async () => {
        const service = await createService(dataSource);
        const other = await createService(dataSource);
        await createPackage(dataSource, service, { code: 'basic' });

        const clash = await asAdmin
          .post('/admin/packages')
          .send(newPackage(service.id))
          .expect(409);
        await asAdmin
          .post('/admin/packages')
          .send(newPackage(other.id))
          .expect(201);

        expect(clash.body).toMatchObject({ code: 'PACKAGE_CODE_TAKEN' });
        expect(await count('packages')).toBe(2);
      });

      it.each([
        ['serviceId', 'not-a-uuid', 'IS_UUID'],
        ['code', 'Basic', 'INVALID_SLUG'],
        ['code', 'a'.repeat(41), 'MAX_LENGTH'],
        ['label', 'A', 'MIN_LENGTH'],
        ['label', 'a'.repeat(81), 'MAX_LENGTH'],
        ['durationHours', 0, 'MIN'],
        ['durationHours', 25, 'MAX'],
        ['durationHours', 2.5, 'IS_INT'],
        ['durationHours', '2', 'IS_INT'],
        ['price', -1, 'MIN'],
        ['price', 1_000_000_001, 'MAX'],
        ['price', 1500.5, 'IS_INT'],
        ['price', '1500000', 'IS_INT'],
        ['price', null, 'IS_INT'],
        ['isTopTier', 'true', 'IS_BOOLEAN'],
        ['sortOrder', -1, 'MIN'],
      ])('refuses %s = %p', async (field, value, code) => {
        const service = await createService(dataSource);

        const { body } = await asAdmin
          .post('/admin/packages')
          .send(newPackage(service.id, { [field]: value }))
          .expect(400);

        expect(body.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field, code })]),
        );
        expect(await count('packages')).toBe(0);
      });

      it.each(['label', 'price', 'durationHours', 'code', 'serviceId'])(
        'refuses a package with no %s',
        async (field) => {
          const service = await createService(dataSource);
          const body: Record<string, unknown> = newPackage(service.id);
          delete body[field];

          await asAdmin.post('/admin/packages').send(body).expect(400);
        },
      );

      it('refuses fields the server decides', async () => {
        const service = await createService(dataSource);

        const { body } = await asAdmin
          .post('/admin/packages')
          .send(
            newPackage(service.id, {
              id: '00000000-0000-4000-8000-000000000000',
              service: {},
            }),
          )
          .expect(400);

        expect(body.details).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ field: 'id', code: 'UNKNOWN_FIELD' }),
            expect.objectContaining({
              field: 'service',
              code: 'UNKNOWN_FIELD',
            }),
          ]),
        );
      });
    });

    describe('changing', () => {
      it('changes only the fields that are sent', async () => {
        const service = await createService(dataSource);
        const pkg = await createPackage(dataSource, service, {
          code: 'basic',
          label: 'Basic',
          durationHours: 2,
          price: 1_000_000,
          isTopTier: true,
        });

        const { body } = await asAdmin
          .patch(`/admin/packages/${pkg.id}`)
          .send({ price: 1_250_000 })
          .expect(200);

        expect(body).toEqual({
          id: pkg.id,
          serviceId: service.id,
          code: 'basic',
          label: 'Basic',
          durationHours: 2,
          price: 1_250_000,
          isTopTier: true,
          isActive: true,
          sortOrder: 0,
        });
      });

      it('cannot be moved to another service', async () => {
        const service = await createService(dataSource);
        const other = await createService(dataSource);
        const pkg = await createPackage(dataSource, service);

        const { body } = await asAdmin
          .patch(`/admin/packages/${pkg.id}`)
          .send({ serviceId: other.id })
          .expect(400);

        expect(body.details).toEqual([
          expect.objectContaining({
            field: 'serviceId',
            code: 'UNKNOWN_FIELD',
          }),
        ]);
      });

      it('answers 409 PACKAGE_CODE_TAKEN for a code a sibling has, but not for its own', async () => {
        const service = await createService(dataSource);
        await createPackage(dataSource, service, { code: 'plus' });
        const pkg = await createPackage(dataSource, service, { code: 'basic' });

        const clash = await asAdmin
          .patch(`/admin/packages/${pkg.id}`)
          .send({ code: 'plus' })
          .expect(409);
        await asAdmin
          .patch(`/admin/packages/${pkg.id}`)
          .send({ code: 'basic', price: 5 })
          .expect(200);

        expect(clash.body).toMatchObject({ code: 'PACKAGE_CODE_TAKEN' });
      });

      it('hides a package from visitors when it is switched off', async () => {
        const service = await createService(dataSource, {
          slug: 'photobooth-klasik',
        });
        const pkg = await createPackage(dataSource, service, {
          label: 'Paket Rahasia',
        });

        await asAdmin
          .patch(`/admin/packages/${pkg.id}`)
          .send({ isActive: false })
          .expect(200);

        expect(
          (await publicGet('/services/photobooth-klasik')).body.packages,
        ).toEqual([]);
        expect((await publicGet('/packages?q=rahasia')).body.data).toEqual([]);
      });

      it('refuses a price that is not a whole number of rupiah', async () => {
        const service = await createService(dataSource);
        const pkg = await createPackage(dataSource, service, {
          price: 1_000_000,
        });

        await asAdmin
          .patch(`/admin/packages/${pkg.id}`)
          .send({ price: 999.99 })
          .expect(400);
        await asAdmin
          .patch(`/admin/packages/${pkg.id}`)
          .send({ price: -5 })
          .expect(400);
        await asAdmin
          .patch(`/admin/packages/${pkg.id}`)
          .send({ price: null })
          .expect(400);

        const [{ price }] = await dataSource.query(
          'SELECT price::int AS price FROM packages WHERE id = $1',
          [pkg.id],
        );
        expect(price).toBe(1_000_000);
      });

      it('answers 404 for a package that does not exist', async () => {
        const { body } = await asAdmin
          .patch('/admin/packages/00000000-0000-4000-8000-000000000000')
          .send({ price: 1 })
          .expect(404);

        expect(body).toMatchObject({ code: 'PACKAGE_NOT_FOUND' });
      });
    });

    describe('deleting', () => {
      it('deletes a package, and answers 404 the second time', async () => {
        const service = await createService(dataSource);
        const pkg = await createPackage(dataSource, service);

        await asAdmin.delete(`/admin/packages/${pkg.id}`).expect(204);
        const again = await asAdmin
          .delete(`/admin/packages/${pkg.id}`)
          .expect(404);

        expect(await count('packages')).toBe(0);
        expect(await count('services')).toBe(1);
        expect(again.body).toMatchObject({ code: 'PACKAGE_NOT_FOUND' });
      });
    });
  });

  describe('add-ons', () => {
    describe('creating', () => {
      it('creates an add-on with the defaults', async () => {
        const { body } = await asAdmin
          .post('/admin/addons')
          .send(newAddon())
          .expect(201);

        expect(body).toEqual({
          id: expect.any(String),
          code: 'extra-hour',
          label: 'Tambah durasi',
          price: 350_000,
          unit: 'jam',
          maxQty: null,
          capByDuration: false,
          isActive: true,
        });
      });

      it('keeps the limits it was given', async () => {
        const { body } = await asAdmin
          .post('/admin/addons')
          .send(newAddon({ maxQty: 4, capByDuration: true, isActive: false }))
          .expect(201);

        expect(body).toMatchObject({
          maxQty: 4,
          capByDuration: true,
          isActive: false,
        });
      });

      it('takes null as "no cap"', async () => {
        const { body } = await asAdmin
          .post('/admin/addons')
          .send(newAddon({ maxQty: null }))
          .expect(201);

        expect(body.maxQty).toBeNull();
      });

      it('answers 409 ADDON_CODE_TAKEN for a code in use', async () => {
        await createAddon(dataSource, { code: 'extra-hour' });

        const { body } = await asAdmin
          .post('/admin/addons')
          .send(newAddon())
          .expect(409);

        expect(body).toMatchObject({ code: 'ADDON_CODE_TAKEN' });
        expect(await count('addons')).toBe(1);
      });

      it.each([
        ['code', 'Extra Hour', 'INVALID_SLUG'],
        ['label', 'A', 'MIN_LENGTH'],
        ['price', -1, 'MIN'],
        ['price', 1.5, 'IS_INT'],
        ['unit', '', 'MIN_LENGTH'],
        ['unit', 'a'.repeat(31), 'MAX_LENGTH'],
        ['maxQty', 0, 'MIN'],
        ['maxQty', 1001, 'MAX'],
        ['maxQty', 2.5, 'IS_INT'],
        ['maxQty', '4', 'IS_INT'],
        ['capByDuration', 'yes', 'IS_BOOLEAN'],
      ])('refuses %s = %p', async (field, value, code) => {
        const { body } = await asAdmin
          .post('/admin/addons')
          .send(newAddon({ [field]: value }))
          .expect(400);

        expect(body.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field, code })]),
        );
        expect(await count('addons')).toBe(0);
      });
    });

    describe('reading', () => {
      it('lists every add-on, switched off ones too, by label', async () => {
        await createAddon(dataSource, { label: 'Bravo', isActive: false });
        await createAddon(dataSource, { label: 'Alpha' });

        const { body } = await asAdmin.get('/admin/addons').expect(200);

        expect(
          (body as Page<{ label: string; isActive: boolean }>).data.map((a) => [
            a.label,
            a.isActive,
          ]),
        ).toEqual([
          ['Alpha', true],
          ['Bravo', false],
        ]);
      });

      it('searches the label and the code, and is paged', async () => {
        await createAddon(dataSource, {
          code: 'extra-hour',
          label: 'Tambah durasi',
        });
        await createAddon(dataSource, { code: 'props', label: 'Properti' });
        await createAddon(dataSource, {
          code: 'props-xl',
          label: 'Properti besar',
        });

        const byLabel = await asAdmin.get('/admin/addons?q=DURASI').expect(200);
        const byCode = await asAdmin
          .get('/admin/addons?q=props&limit=1&page=2')
          .expect(200);

        expect(
          (byLabel.body as Page<{ code: string }>).data.map((a) => a.code),
        ).toEqual(['extra-hour']);
        expect(
          (byCode.body as Page<{ code: string }>).data.map((a) => a.code),
        ).toEqual(['props-xl']);
        expect((byCode.body as Page<object>).meta).toEqual({
          page: 2,
          limit: 1,
          total: 2,
          totalPages: 2,
        });
      });
    });

    describe('changing', () => {
      it('changes only the fields that are sent', async () => {
        const addon = await createAddon(dataSource, {
          label: 'Same',
          price: 100_000,
          maxQty: 3,
          unit: 'jam',
        });

        const { body } = await asAdmin
          .patch(`/admin/addons/${addon.id}`)
          .send({ price: 120_000 })
          .expect(200);

        expect(body).toMatchObject({
          label: 'Same',
          price: 120_000,
          maxQty: 3,
          unit: 'jam',
        });
      });

      it('removes the cap when told null, and keeps it when the field is left out', async () => {
        const addon = await createAddon(dataSource, { maxQty: 3 });

        const kept = await asAdmin
          .patch(`/admin/addons/${addon.id}`)
          .send({ label: 'Renamed' })
          .expect(200);
        const cleared = await asAdmin
          .patch(`/admin/addons/${addon.id}`)
          .send({ maxQty: null })
          .expect(200);

        expect(kept.body.maxQty).toBe(3);
        expect(cleared.body.maxQty).toBeNull();
      });

      it('hides an add-on from visitors when it is switched off', async () => {
        const service = await createService(dataSource, {
          slug: 'photobooth-klasik',
        });
        const addon = await createAddon(dataSource);
        await offerAddon(dataSource, service, addon);
        expect(
          (await publicGet('/services/photobooth-klasik')).body.addons,
        ).toHaveLength(1);

        await asAdmin
          .patch(`/admin/addons/${addon.id}`)
          .send({ isActive: false })
          .expect(200);

        expect(
          (await publicGet('/services/photobooth-klasik')).body.addons,
        ).toEqual([]);
      });

      it('answers 409 ADDON_CODE_TAKEN for a code another add-on has', async () => {
        await createAddon(dataSource, { code: 'taken' });
        const addon = await createAddon(dataSource, { code: 'mine' });

        const { body } = await asAdmin
          .patch(`/admin/addons/${addon.id}`)
          .send({ code: 'taken' })
          .expect(409);

        expect(body).toMatchObject({ code: 'ADDON_CODE_TAKEN' });
      });

      it('answers 404 for an add-on that does not exist', async () => {
        const { body } = await asAdmin
          .patch('/admin/addons/00000000-0000-4000-8000-000000000000')
          .send({ price: 1 })
          .expect(404);

        expect(body).toMatchObject({ code: 'ADDON_NOT_FOUND' });
      });
    });

    describe('deleting', () => {
      it('deletes an add-on nobody offers, and answers 404 the second time', async () => {
        const addon = await createAddon(dataSource);

        await asAdmin.delete(`/admin/addons/${addon.id}`).expect(204);
        const again = await asAdmin
          .delete(`/admin/addons/${addon.id}`)
          .expect(404);

        expect(await count('addons')).toBe(0);
        expect(again.body).toMatchObject({ code: 'ADDON_NOT_FOUND' });
      });

      it('answers 409 IN_USE while a service offers it, and changes nothing', async () => {
        const service = await createService(dataSource);
        const addon = await createAddon(dataSource);
        await offerAddon(dataSource, service, addon);

        const { body } = await asAdmin
          .delete(`/admin/addons/${addon.id}`)
          .expect(409);

        expect(body).toMatchObject({
          code: 'IN_USE',
          details: { resource: 'addon' },
        });
        expect(await count('addons')).toBe(1);
        expect(await count('service_addons')).toBe(1);
      });

      it('is not blocked by a service that has switched it off, and clears that note', async () => {
        const service = await createService(dataSource);
        const addon = await createAddon(dataSource);
        await offerAddon(dataSource, service, addon, { isEnabled: false });

        await asAdmin.delete(`/admin/addons/${addon.id}`).expect(204);

        expect(await count('addons')).toBe(0);
        expect(await count('service_addons')).toBe(0);
      });

      it('is blocked by one service even when another had switched it off, and keeps both notes', async () => {
        const offering = await createService(dataSource);
        const declining = await createService(dataSource);
        const addon = await createAddon(dataSource);
        await offerAddon(dataSource, offering, addon);
        await offerAddon(dataSource, declining, addon, { isEnabled: false });

        await asAdmin.delete(`/admin/addons/${addon.id}`).expect(409);

        // The refusal rolled the whole attempt back, including the clean-up of the switched-off note.
        expect(await count('service_addons')).toBe(2);
      });

      it('can be deleted after the service stops offering it', async () => {
        const service = await createService(dataSource);
        const addon = await createAddon(dataSource);
        await offerAddon(dataSource, service, addon);
        await asAdmin.delete(`/admin/addons/${addon.id}`).expect(409);

        await asAdmin
          .put(`/admin/services/${service.id}/addons`)
          .send({ rules: [] })
          .expect(200);
        await asAdmin.delete(`/admin/addons/${addon.id}`).expect(204);
      });
    });
  });

  describe('which add-ons a service offers', () => {
    const rulesOf = async (serviceId: string) =>
      (await asAdmin.get(`/admin/services/${serviceId}`).expect(200)).body
        .addonRules as ServiceBody['addonRules'];

    it('sets the rules, and visitors see exactly the ones that are on', async () => {
      const service = await createService(dataSource, {
        slug: 'photobooth-klasik',
      });
      const hour = await createAddon(dataSource, {
        code: 'extra-hour',
        label: 'A',
      });
      const backdrop = await createAddon(dataSource, {
        code: 'backdrop',
        label: 'B',
      });
      const props = await createAddon(dataSource, {
        code: 'props',
        label: 'C',
      });

      const { body } = await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send({
          rules: [
            { addonId: hour.id, isEnabled: true, requiresTopTier: false },
            { addonId: backdrop.id, isEnabled: true, requiresTopTier: true },
            { addonId: props.id, isEnabled: false, requiresTopTier: true },
          ],
        })
        .expect(200);

      expect((body as ServiceBody).addonRules).toEqual([
        expect.objectContaining({
          code: 'extra-hour',
          isEnabled: true,
          requiresTopTier: false,
        }),
        expect.objectContaining({
          code: 'backdrop',
          isEnabled: true,
          requiresTopTier: true,
        }),
        expect.objectContaining({
          code: 'props',
          isEnabled: false,
          requiresTopTier: true,
        }),
      ]);
      const visible = (await publicGet('/services/photobooth-klasik')).body
        .addons;
      expect(visible).toEqual([
        expect.objectContaining({ code: 'extra-hour', requiresTopTier: false }),
        expect.objectContaining({ code: 'backdrop', requiresTopTier: true }),
      ]);
    });

    it('replaces the whole set: an add-on left out stops being offered', async () => {
      const service = await createService(dataSource);
      const kept = await createAddon(dataSource);
      const dropped = await createAddon(dataSource);
      await offerAddon(dataSource, service, kept);
      await offerAddon(dataSource, service, dropped, { requiresTopTier: true });

      await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send({
          rules: [
            { addonId: kept.id, isEnabled: true, requiresTopTier: false },
          ],
        })
        .expect(200);

      const rules = await rulesOf(service.id);
      expect(rules.find((r) => r.addonId === kept.id)).toMatchObject({
        isEnabled: true,
      });
      expect(rules.find((r) => r.addonId === dropped.id)).toMatchObject({
        isEnabled: false,
        requiresTopTier: false,
      });
      expect(await count('service_addons')).toBe(1);
    });

    it('with an empty list, stops offering everything', async () => {
      const service = await createService(dataSource);
      await offerAddon(dataSource, service, await createAddon(dataSource));
      await offerAddon(dataSource, service, await createAddon(dataSource));

      const { body } = await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send({ rules: [] })
        .expect(200);

      expect((body as ServiceBody).addonRules.every((r) => !r.isEnabled)).toBe(
        true,
      );
      expect(await count('service_addons')).toBe(0);
    });

    it('gives the same result when sent twice', async () => {
      const service = await createService(dataSource);
      const addon = await createAddon(dataSource);
      const body = {
        rules: [{ addonId: addon.id, isEnabled: true, requiresTopTier: true }],
      };

      const first = await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send(body)
        .expect(200);
      const second = await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send(body)
        .expect(200);

      expect(second.body).toEqual(first.body);
      expect(await count('service_addons')).toBe(1);
    });

    it('does not touch another service’s rules', async () => {
      const service = await createService(dataSource);
      const other = await createService(dataSource);
      const addon = await createAddon(dataSource);
      await offerAddon(dataSource, other, addon, { requiresTopTier: true });

      await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send({ rules: [] })
        .expect(200);

      expect(await rulesOf(other.id)).toEqual([
        expect.objectContaining({
          addonId: addon.id,
          isEnabled: true,
          requiresTopTier: true,
        }),
      ]);
    });

    it('answers 404 ADDON_NOT_FOUND for an add-on that does not exist, and leaves the old rules as they were', async () => {
      const service = await createService(dataSource);
      const old = await createAddon(dataSource);
      const fresh = await createAddon(dataSource);
      await offerAddon(dataSource, service, old);

      const { body } = await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send({
          rules: [
            { addonId: fresh.id, isEnabled: true, requiresTopTier: false },
            {
              addonId: '00000000-0000-4000-8000-000000000000',
              isEnabled: true,
              requiresTopTier: false,
            },
          ],
        })
        .expect(404);

      expect(body).toMatchObject({ code: 'ADDON_NOT_FOUND' });
      // All or nothing: the half that was fine was not applied, and the old rule was not deleted.
      const rows = await dataSource.query(
        'SELECT addon_id FROM service_addons',
      );
      expect(rows).toEqual([{ addon_id: old.id }]);
    });

    it('answers 404 SERVICE_NOT_FOUND for a service that does not exist', async () => {
      const { body } = await asAdmin
        .put('/admin/services/00000000-0000-4000-8000-000000000000/addons')
        .send({ rules: [] })
        .expect(404);

      expect(body).toMatchObject({ code: 'SERVICE_NOT_FOUND' });
    });

    it.each([
      ['no rules at all', {}],
      ['rules that is not a list', { rules: 'all' }],
      [
        'an addonId that is not a UUID',
        { rules: [{ addonId: '1', isEnabled: true, requiresTopTier: false }] },
      ],
      [
        'a flag that is not a boolean',
        {
          rules: [
            {
              addonId: '00000000-0000-4000-8000-000000000001',
              isEnabled: 'yes',
              requiresTopTier: false,
            },
          ],
        },
      ],
      [
        'a flag that is missing',
        {
          rules: [
            {
              addonId: '00000000-0000-4000-8000-000000000001',
              isEnabled: true,
            },
          ],
        },
      ],
      [
        'a field a rule does not have',
        {
          rules: [
            {
              addonId: '00000000-0000-4000-8000-000000000001',
              isEnabled: true,
              requiresTopTier: false,
              price: 1,
            },
          ],
        },
      ],
      ['an unknown field beside the rules', { rules: [], note: 'x' }],
    ])('refuses %s', async (_name, body) => {
      const service = await createService(dataSource);

      const { body: answer } = await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send(body)
        .expect(400);

      expect(answer).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('refuses the same add-on twice', async () => {
      const service = await createService(dataSource);
      const addon = await createAddon(dataSource);
      const rule = {
        addonId: addon.id,
        isEnabled: true,
        requiresTopTier: false,
      };

      const { body } = await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send({ rules: [rule, rule] })
        .expect(400);

      expect(body.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'rules', code: 'ARRAY_UNIQUE' }),
        ]),
      );
    });

    it('refuses more rules than there can sensibly be', async () => {
      const service = await createService(dataSource);
      const rules = Array.from({ length: 201 }, (_, i) => ({
        addonId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        isEnabled: true,
        requiresTopTier: false,
      }));

      await asAdmin
        .put(`/admin/services/${service.id}/addons`)
        .send({ rules })
        .expect(400);
    });

    it('waits its turn when another admin is saving the same service', async () => {
      const service = await createService(dataSource);
      // A second connection takes the service's row lock, as a concurrent save would.
      const other = dataSource.createQueryRunner();
      await other.connect();
      await other.startTransaction();
      await other.query('SELECT id FROM services WHERE id = $1 FOR UPDATE', [
        service.id,
      ]);

      try {
        let finished = false;
        const saving = asAdmin
          .put(`/admin/services/${service.id}/addons`)
          .send({ rules: [] })
          .then((response) => {
            finished = true;
            return response;
          });

        await sleep(500);
        expect(finished).toBe(false); // still waiting for the lock

        await other.commitTransaction();
        const response = await saving;
        expect(response.status).toBe(200);
      } finally {
        if (other.isTransactionActive) await other.rollbackTransaction();
        await other.release();
      }
    });
  });

  describe('what the database refuses even if the API were bypassed', () => {
    it.each([
      [
        'a negative price',
        `INSERT INTO packages (service_id, code, label, duration_hours, price) VALUES ($1, 'x', 'X', 2, -1)`,
        'packages_price_chk',
      ],
      [
        'a duration of 0 hours',
        `INSERT INTO packages (service_id, code, label, duration_hours, price) VALUES ($1, 'x', 'X', 0, 1)`,
        'packages_duration_chk',
      ],
      [
        'a duration of 25 hours',
        `INSERT INTO packages (service_id, code, label, duration_hours, price) VALUES ($1, 'x', 'X', 25, 1)`,
        'packages_duration_chk',
      ],
    ])('%s in a package', async (_name, sql, constraint) => {
      const service = await createService(dataSource);

      await expect(dataSource.query(sql, [service.id])).rejects.toThrow(
        constraint,
      );
    });

    it.each([
      [
        'a negative price',
        `INSERT INTO addons (code, label, price, unit) VALUES ('x', 'X', -1, 'jam')`,
        'addons_price_chk',
      ],
      [
        'a cap of 0',
        `INSERT INTO addons (code, label, price, unit, max_qty) VALUES ('x', 'X', 1, 'jam', 0)`,
        'addons_max_qty_chk',
      ],
    ])('%s in an add-on', async (_name, sql, constraint) => {
      await expect(dataSource.query(sql)).rejects.toThrow(constraint);
    });

    it('a package for a service that does not exist', async () => {
      await expect(
        dataSource.query(
          `INSERT INTO packages (service_id, code, label, duration_hours, price) VALUES ('00000000-0000-4000-8000-000000000000', 'x', 'X', 2, 1)`,
        ),
      ).rejects.toThrow('foreign key');
    });

    it('deleting a service that has packages, or an add-on a service offers', async () => {
      const service = await createService(dataSource);
      await createPackage(dataSource, service);
      const addon = await createAddon(dataSource);
      await offerAddon(dataSource, service, addon);

      await expect(
        dataSource.query('DELETE FROM services WHERE id = $1', [service.id]),
      ).rejects.toThrow('foreign key');
      await expect(
        dataSource.query('DELETE FROM addons WHERE id = $1', [addon.id]),
      ).rejects.toThrow('foreign key');
    });
  });
});
