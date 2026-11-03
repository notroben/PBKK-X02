import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getOptionsToken } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { UserRole, UserStatus } from '../src/users/user.entity';
import { accessTokenFor, API, bearer } from './helpers/auth';
import { resetDatabase } from './helpers/database';
import { createUser } from './helpers/factories';
import { RbacProbeController } from './helpers/rbac-probe.controller';
import { createTestApp } from './helpers/test-app';

type Actor = 'anonymous' | UserRole;
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Signs whatever claims a test wants with the real secret, which the application's own signer would not allow. */
const signer = new JwtService({ secret: process.env.JWT_SECRET });
const strangerSigner = new JwtService({
  secret: 'a-different-secret-that-is-long-enough-0123456789',
});

const base64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

describe('Access control (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let resetThrottle: () => void;

  const call = (method: Method, path: string, authorization?: string) => {
    const test = request(app.getHttpServer())[method](path);
    return authorization ? test.set('Authorization', authorization) : test;
  };

  beforeAll(async () => {
    ({ app, dataSource, resetThrottle } = await createTestApp({
      controllers: [RbacProbeController],
    }));
  });

  beforeEach(async () => {
    resetThrottle();
    await resetDatabase(dataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('the role matrix', () => {
    // [route, what each kind of caller gets]. Anything not allowed is refused, never ignored.
    const MATRIX: [string, Record<Actor, number>][] = [
      [
        '/probe/public',
        { anonymous: 200, customer: 200, operator: 200, admin: 200 },
      ],
      [
        '/probe/any',
        { anonymous: 401, customer: 200, operator: 200, admin: 200 },
      ],
      [
        '/staff/probe',
        { anonymous: 401, customer: 403, operator: 200, admin: 200 },
      ],
      [
        '/admin/probe',
        { anonymous: 401, customer: 403, operator: 403, admin: 200 },
      ],
    ];
    const cases = MATRIX.flatMap(([path, expected]) =>
      (Object.keys(expected) as Actor[]).map(
        (actor) => [path, actor, expected[actor]] as const,
      ),
    );

    it.each(cases)('GET %s as %s answers %i', async (path, actor, status) => {
      let authorization: string | undefined;
      if (actor !== 'anonymous') {
        const { user } = await createUser(dataSource, { role: actor });
        authorization = bearer(accessTokenFor(app, user));
      }

      const response = await call('get', `${API}${path}`, authorization);

      expect(response.status).toBe(status);
      if (status === 401) {
        expect(response.body).toMatchObject({ code: 'UNAUTHORIZED' });
      }
      if (status === 403) {
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      }
    });
  });

  describe('a token that is not good enough', () => {
    const now = () => Math.floor(Date.now() / 1000);

    // Each builds the Authorization header for a user that exists and is active.
    const BAD_TOKENS: [string, (userId: string) => string | undefined][] = [
      ['no Authorization header at all', () => undefined],
      ['a Bearer scheme with no token', () => 'Bearer'],
      ['the wrong scheme', () => 'Basic dXNlcjpwYXNz'],
      ['a token that is not a JWT', () => 'Bearer not-a-jwt'],
      [
        'a token signed with another secret',
        (id) =>
          bearer(
            strangerSigner.sign({ sub: id, role: 'admin' }, { expiresIn: 900 }),
          ),
      ],
      [
        'an expired token',
        (id) =>
          bearer(signer.sign({ sub: id, role: 'customer', exp: now() - 60 })),
      ],
      [
        'a token that says alg none, so has no signature at all',
        (id) =>
          bearer(
            `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: id, role: 'admin', exp: now() + 900 })}.`,
          ),
      ],
      [
        'a token signed with another algorithm, even with the right secret',
        (id) =>
          bearer(
            signer.sign(
              { sub: id, role: 'customer' },
              { algorithm: 'HS384', expiresIn: 900 },
            ),
          ),
      ],
      [
        'a valid token whose payload was edited to say admin',
        (id) => {
          const [header, , signature] = signer
            .sign({ sub: id, role: 'customer' }, { expiresIn: 900 })
            .split('.');
          const forged = base64url({
            sub: id,
            role: 'admin',
            exp: now() + 900,
          });
          return bearer(`${header}.${forged}.${signature}`);
        },
      ],
      [
        'a signed token whose subject is not a UUID',
        () =>
          bearer(
            signer.sign({ sub: 'admin', role: 'admin' }, { expiresIn: 900 }),
          ),
      ],
      [
        'a signed token with no subject',
        () => bearer(signer.sign({ role: 'admin' }, { expiresIn: 900 })),
      ],
      [
        'a signed token for a user that does not exist',
        () =>
          bearer(
            signer.sign(
              { sub: '00000000-0000-4000-8000-000000000000', role: 'admin' },
              { expiresIn: 900 },
            ),
          ),
      ],
    ];

    it.each(BAD_TOKENS)('is refused with 401: %s', async (_name, header) => {
      const { user } = await createUser(dataSource);

      const response = await call('get', `${API}/auth/me`, header(user.id));

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'UNAUTHORIZED' });
    });

    it('is refused in the standard error shape, without saying what was wrong', async () => {
      const response = await call(
        'get',
        `${API}/auth/me`,
        'Bearer not-a-jwt',
      ).expect(401);

      expect(response.body).toEqual({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
        path: '/api/v1/auth/me',
        timestamp: expect.any(String),
      });
    });
  });

  describe('a valid token is only as good as the account behind it', () => {
    it('stops working the moment the account is disabled, long before the token expires', async () => {
      const { user } = await createUser(dataSource);
      const authorization = bearer(accessTokenFor(app, user));
      await call('get', `${API}/auth/me`, authorization).expect(200);

      await dataSource.query('UPDATE users SET status = $1 WHERE id = $2', [
        UserStatus.Disabled,
        user.id,
      ]);

      await call('get', `${API}/auth/me`, authorization).expect(401);
    });

    it('stops working when the account is deleted', async () => {
      const { user } = await createUser(dataSource);
      const authorization = bearer(accessTokenFor(app, user));

      await dataSource.query('DELETE FROM users WHERE id = $1', [user.id]);

      await call('get', `${API}/auth/me`, authorization).expect(401);
    });

    it('takes a demotion into account at once: the role comes from the database, not the token', async () => {
      const { user } = await createUser(dataSource, { role: UserRole.Admin });
      const authorization = bearer(accessTokenFor(app, user)); // the token says admin
      await call('get', `${API}/admin/probe`, authorization).expect(200);

      await dataSource.query(
        `UPDATE users SET role = 'customer', whatsapp = '6281234567890' WHERE id = $1`,
        [user.id],
      );

      await call('get', `${API}/admin/probe`, authorization).expect(403);
    });

    it('takes a promotion into account at once, too', async () => {
      const { user } = await createUser(dataSource); // a customer, and the token says so
      const authorization = bearer(accessTokenFor(app, user));
      await call('get', `${API}/staff/probe`, authorization).expect(403);

      await dataSource.query(
        `UPDATE users SET role = 'operator' WHERE id = $1`,
        [user.id],
      );

      await call('get', `${API}/staff/probe`, authorization).expect(200);
    });

    it('ignores a role claim that disagrees with the database, even in a properly signed token', async () => {
      const { user } = await createUser(dataSource); // a customer
      const claimsAdmin = bearer(
        signer.sign({ sub: user.id, role: 'admin' }, { expiresIn: 900 }),
      );

      await call('get', `${API}/admin/probe`, claimsAdmin).expect(403);
    });
  });

  describe('every route is closed unless it says otherwise', () => {
    // The only routes that may be called without signing in. Adding a route to the application
    // does not add it here, so a forgotten @Public() cannot go unnoticed, and a forgotten
    // authentication check shows up as a failure below.
    const PUBLIC_ROUTES = new Set([
      'GET /api/v1/health',
      'POST /api/v1/auth/register',
      'POST /api/v1/auth/login',
      'POST /api/v1/auth/refresh',
      'GET /api/v1/services',
      'GET /api/v1/services/{slug}',
      'GET /api/v1/packages',
      'GET /api/v1/locations',
      'GET /api/v1/locations/{id}/availability',
      'GET /api/v1/probe/public',
    ]);

    interface Route {
      method: Method;
      path: string;
      label: string;
    }

    async function routesOfTheApplication(): Promise<Route[]> {
      const document = (await call('get', '/api/docs-json').expect(200))
        .body as {
        paths: Record<string, Record<string, unknown>>;
      };
      const methods: Method[] = ['get', 'post', 'put', 'patch', 'delete'];
      return Object.entries(document.paths).flatMap(([path, item]) =>
        methods
          .filter((method) => method in item)
          .map((method) => ({
            method,
            // A path parameter needs some value; any UUID will do, since the guards run first.
            path: path.replace(
              /\{[^}]+\}/g,
              '00000000-0000-4000-8000-000000000000',
            ),
            label: `${method.toUpperCase()} ${path}`,
          })),
      );
    }

    it('answers 401 to every route that is not on the public list, when nobody has signed in', async () => {
      const routes = (await routesOfTheApplication()).filter(
        (route) => !PUBLIC_ROUTES.has(route.label),
      );
      // Guards against the sweep passing because it found nothing to sweep.
      expect(routes.map((r) => r.label)).toEqual(
        expect.arrayContaining([
          'GET /api/v1/auth/me',
          'POST /api/v1/auth/logout',
          'GET /api/v1/staff/probe',
          'GET /api/v1/admin/probe',
        ]),
      );

      const failures: string[] = [];
      for (const route of routes) {
        const { status } = await call(route.method, route.path);
        if (status !== 401) failures.push(`${route.label} answered ${status}`);
      }

      expect(failures).toEqual([]);
    });

    it('answers 403 to a customer on every route under /staff and /admin', async () => {
      const { user } = await createUser(dataSource);
      const authorization = bearer(accessTokenFor(app, user));
      const routes = (await routesOfTheApplication()).filter((route) =>
        /^\/api\/v1\/(staff|admin)\//.test(route.path),
      );
      expect(routes.length).toBeGreaterThanOrEqual(2);

      const failures: string[] = [];
      for (const route of routes) {
        const { status } = await call(route.method, route.path, authorization);
        if (status !== 403) failures.push(`${route.label} answered ${status}`);
      }

      expect(failures).toEqual([]);
    });

    it('answers 403 to an operator on every route under /admin', async () => {
      const { user } = await createUser(dataSource, {
        role: UserRole.Operator,
      });
      const authorization = bearer(accessTokenFor(app, user));
      const routes = (await routesOfTheApplication()).filter((route) =>
        route.path.startsWith('/api/v1/admin/'),
      );
      expect(routes.length).toBeGreaterThanOrEqual(1);

      const failures: string[] = [];
      for (const route of routes) {
        const { status } = await call(route.method, route.path, authorization);
        if (status !== 403) failures.push(`${route.label} answered ${status}`);
      }

      expect(failures).toEqual([]);
    });
  });
});

describe('Rate limiting and authentication (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    ({ app } = await createTestApp({
      controllers: [RbacProbeController],
      override: (builder) =>
        builder
          .overrideProvider(getOptionsToken())
          .useValue({ throttlers: [{ ttl: 60_000, limit: 3 }] }),
    }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('throttles a flood of requests that carry no token, instead of only rejecting each one', async () => {
    const get = () => request(app.getHttpServer()).get(`${API}/probe/any`);

    for (let attempt = 1; attempt <= 3; attempt++) {
      await get().expect(401);
    }

    // If authentication ran first, this would still be a 401 and the limiter would never see it.
    await get().expect(429);
  });
});
