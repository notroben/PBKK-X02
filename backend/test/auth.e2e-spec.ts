import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { PasswordService } from '../src/auth/password.service';
import {
  hashToken,
  RefreshTokenService,
} from '../src/auth/refresh-token.service';
import { UserRole, UserStatus } from '../src/users/user.entity';
import {
  accessTokenFor,
  API,
  bearer,
  cookieHeader,
  decodeJwt,
  logIn,
  refreshTokenFrom,
} from './helpers/auth';
import { resetDatabase } from './helpers/database';
import type { FakeClock } from './helpers/fake-clock';
import { createUser } from './helpers/factories';
import { createTestApp } from './helpers/test-app';

const VALID_REGISTRATION = {
  email: 'budi@example.com',
  password: 'tompel-2026-ok',
  fullName: 'Budi Santoso',
  whatsapp: '0812-3456-7890',
};

interface ErrorBody {
  statusCode: number;
  code: string;
  details?: { field: string; code: string }[];
}

describe('Authentication (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let clock: FakeClock;
  let resetThrottle: () => void;

  const http = () => request(app.getHttpServer());
  const register = (body: object) =>
    http().post(`${API}/auth/register`).send(body);
  const login = (body: object) => http().post(`${API}/auth/login`).send(body);
  const refresh = (refreshToken?: string) => {
    const call = http().post(`${API}/auth/refresh`);
    return refreshToken ? call.set('Cookie', cookieHeader(refreshToken)) : call;
  };
  const logout = (accessToken: string, refreshToken?: string) => {
    const call = http()
      .post(`${API}/auth/logout`)
      .set('Authorization', bearer(accessToken));
    return refreshToken ? call.set('Cookie', cookieHeader(refreshToken)) : call;
  };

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

  describe('POST /auth/register', () => {
    it('creates a customer, normalising the email and the WhatsApp number', async () => {
      const response = await register({
        ...VALID_REGISTRATION,
        email: '  Budi@Example.COM ',
      }).expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        email: 'budi@example.com',
        fullName: 'Budi Santoso',
        whatsapp: '6281234567890',
        role: 'customer',
      });
    });

    it('stores an argon2id hash, never the password, and never returns either', async () => {
      const response = await register(VALID_REGISTRATION).expect(201);

      const [row] = await dataSource.query(
        'SELECT password_hash, role, status FROM users',
      );
      expect(row.password_hash).toMatch(/^\$argon2id\$/);
      expect(row.password_hash).not.toContain(VALID_REGISTRATION.password);
      expect(row).toMatchObject({ role: 'customer', status: 'active' });
      expect(response.text).not.toContain('argon2');
      expect(response.text).not.toContain(VALID_REGISTRATION.password);
    });

    it('refuses a second account for the same email, whatever its case', async () => {
      await register(VALID_REGISTRATION).expect(201);

      const response = await register({
        ...VALID_REGISTRATION,
        email: 'BUDI@example.com',
      }).expect(409);

      expect(response.body).toMatchObject({ code: 'EMAIL_TAKEN' });
      await expect(
        dataSource.query('SELECT 1 FROM users'),
      ).resolves.toHaveLength(1);
    });

    it('lets exactly one of two simultaneous registrations for one email win', async () => {
      const responses = await Promise.all([
        register(VALID_REGISTRATION),
        register(VALID_REGISTRATION),
      ]);

      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      await expect(
        dataSource.query('SELECT 1 FROM users'),
      ).resolves.toHaveLength(1);
    });

    it.each([
      ['too short', 'abc123', 'MIN_LENGTH'],
      ['nine characters', 'abcdefgh1', 'MIN_LENGTH'],
      ['no digit', 'only-letters-here', 'NEEDS_DIGIT'],
      ['no letter', '1234567890', 'NEEDS_LETTER'],
      ['over 128 characters', `a1${'x'.repeat(127)}`, 'MAX_LENGTH'],
    ])('rejects a password that is %s', async (_name, password, code) => {
      const response = await register({
        ...VALID_REGISTRATION,
        password,
      }).expect(400);

      const body = response.body as ErrorBody;
      expect(body.code).toBe('VALIDATION_FAILED');
      expect(body.details).toContainEqual(
        expect.objectContaining({ field: 'password', code }),
      );
      expect(response.text).not.toContain(password); // never echoed back
    });

    it('accepts exactly 10 characters and exactly 128', async () => {
      await register({ ...VALID_REGISTRATION, password: 'abcdefghi1' }).expect(
        201,
      );
      await register({
        ...VALID_REGISTRATION,
        email: 'second@example.com',
        password: `a1${'x'.repeat(126)}`,
      }).expect(201);
    });

    it.each([
      ['not an email', { email: 'budi-at-example' }, 'email', 'IS_EMAIL'],
      [
        'a landline',
        { whatsapp: '021 5551234' },
        'whatsapp',
        'INVALID_WHATSAPP',
      ],
      [
        'junk digits',
        { whatsapp: '123123123123' },
        'whatsapp',
        'INVALID_WHATSAPP',
      ],
      ['a one-letter name', { fullName: 'B' }, 'fullName', 'MIN_LENGTH'],
      ['a name of only spaces', { fullName: '   ' }, 'fullName', 'MIN_LENGTH'],
    ])('rejects %s', async (_name, change, field, code) => {
      const response = await register({
        ...VALID_REGISTRATION,
        ...change,
      }).expect(400);

      expect((response.body as ErrorBody).details).toContainEqual(
        expect.objectContaining({ field, code }),
      );
    });

    it('reports every missing field at once', async () => {
      const response = await register({}).expect(400);

      const fields = (response.body as ErrorBody).details?.map((d) => d.field);
      expect(fields).toEqual(
        expect.arrayContaining(['email', 'password', 'fullName', 'whatsapp']),
      );
    });

    it('cannot be used to become staff: role, status and id are not accepted', async () => {
      const response = await register({
        ...VALID_REGISTRATION,
        role: 'admin',
        status: 'active',
        id: '00000000-0000-4000-8000-000000000000',
        passwordHash: 'x',
      }).expect(400);

      const unknown = (response.body as ErrorBody).details?.filter(
        (d) => d.code === 'UNKNOWN_FIELD',
      );
      expect(unknown?.map((d) => d.field).sort()).toEqual([
        'id',
        'passwordHash',
        'role',
        'status',
      ]);
      await expect(
        dataSource.query('SELECT 1 FROM users'),
      ).resolves.toHaveLength(0);
    });

    it('is limited to 10 an hour from one address', async () => {
      for (let i = 0; i < 10; i++) {
        await register({
          ...VALID_REGISTRATION,
          email: `person${i}@example.com`,
        }).expect(201);
      }

      const response = await register({
        ...VALID_REGISTRATION,
        email: 'one-too-many@example.com',
      }).expect(429);

      expect(response.body).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    });
  });

  describe('POST /auth/login', () => {
    it('returns an access token and the profile, and sets the refresh token as an httpOnly cookie', async () => {
      const { user, password } = await createUser(dataSource, {
        email: 'budi@example.com',
        fullName: 'Budi Santoso',
        whatsapp: '6281234567890',
      });

      const response = await login({
        email: 'budi@example.com',
        password,
      }).expect(200);

      expect(response.body).toEqual({
        accessToken: expect.any(String),
        expiresIn: 900,
        user: {
          id: user.id,
          email: 'budi@example.com',
          fullName: 'Budi Santoso',
          whatsapp: '6281234567890',
          role: 'customer',
        },
      });
      const refreshToken = refreshTokenFrom(response);
      expect(refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/); // 256 random bits
      expect(response.text).not.toContain(refreshToken);
    });

    it('signs a 15-minute HS256 token that carries only the subject and the role', async () => {
      const { user, password } = await createUser(dataSource, {
        role: UserRole.Operator,
      });

      const response = await login({ email: user.email, password }).expect(200);

      const { header, claims } = decodeJwt(response.body.accessToken);
      expect(header).toEqual({ alg: 'HS256', typ: 'JWT' });
      expect(Object.keys(claims).sort()).toEqual(['exp', 'iat', 'role', 'sub']);
      expect(claims).toMatchObject({ sub: user.id, role: 'operator' });
      expect(Number(claims.exp) - Number(claims.iat)).toBe(900);
    });

    it('sets a cookie the browser keeps from page scripts, other sites and other routes', async () => {
      const { user, password } = await createUser(dataSource);

      const response = await login({ email: user.email, password }).expect(200);

      const [cookie] = response.headers['set-cookie'] as unknown as string[];
      expect(cookie).toContain('HttpOnly'); // not readable by JavaScript
      expect(cookie).toContain('SameSite=Strict'); // not sent from another site
      expect(cookie).toContain('Path=/api/v1/auth'); // not sent to the catalogue or orders
      expect(cookie).not.toContain('Secure'); // https-only is for production; tests run over http
      const expires = new Date(/Expires=([^;]+)/.exec(cookie)![1]);
      const sevenDays = 7 * 24 * 60 * 60 * 1000;
      expect(
        Math.abs(expires.getTime() - (clock.now().getTime() + sevenDays)),
      ).toBeLessThan(2000);
    });

    it('stores only the hash of the refresh token, and records when and from where', async () => {
      const { user, password } = await createUser(dataSource);

      const response = await login({ email: user.email, password })
        .set('User-Agent', 'FotoMpelTest/1.0')
        .expect(200);

      const refreshToken = refreshTokenFrom(response)!;
      const [row] = await dataSource.query(
        'SELECT token_hash, user_agent, ip, revoked_at, replaced_by_id FROM refresh_tokens',
      );
      expect(row.token_hash).toBe(hashToken(refreshToken));
      expect(row.token_hash).not.toBe(refreshToken);
      expect(row).toMatchObject({
        user_agent: 'FotoMpelTest/1.0',
        revoked_at: null,
        replaced_by_id: null,
      });
      expect(row.ip).toBeTruthy();
    });

    it('records the time of the login', async () => {
      const { user, password } = await createUser(dataSource);

      await login({ email: user.email, password }).expect(200);

      const [row] = await dataSource.query('SELECT last_login_at FROM users');
      expect(new Date(row.last_login_at).getTime()).toBe(clock.now().getTime());
    });

    it('finds the account whatever case the email is typed in', async () => {
      const { password } = await createUser(dataSource, {
        email: 'budi@example.com',
      });

      await login({ email: ' BUDI@Example.com ', password }).expect(200);
    });

    it('finds an account whose stored email is not lower-case, because the lookup ignores case itself', async () => {
      // The factory stores what it is given. Registration always lower-cases, so this stands for
      // any future code path that forgets to.
      const { password } = await createUser(dataSource, {
        email: 'Budi@Example.com',
      });

      await login({ email: 'budi@example.com', password }).expect(200);
    });

    it('answers a wrong password and an unknown email identically', async () => {
      const { user } = await createUser(dataSource);

      const wrongPassword = await login({
        email: user.email,
        password: 'not-the-password-1',
      }).expect(401);
      const unknownEmail = await login({
        email: 'nobody@example.com',
        password: 'not-the-password-1',
      }).expect(401);

      // Everything but the timestamp must match, or the difference tells an attacker which emails exist.
      const withoutTimestamp = (body: Record<string, unknown>) => {
        const copy = { ...body };
        delete copy.timestamp;
        return copy;
      };
      expect(withoutTimestamp(wrongPassword.body)).toEqual(
        withoutTimestamp(unknownEmail.body),
      );
      expect(wrongPassword.body).toMatchObject({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
      });
      expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    });

    it('spends the time of a real password check even when the email is unknown', async () => {
      const passwords = app.get(PasswordService);
      const spendTime = jest.spyOn(passwords, 'spendTime');
      const { user, password } = await createUser(dataSource);

      await login({ email: user.email, password }).expect(200);
      expect(spendTime).not.toHaveBeenCalled();

      await login({ email: 'nobody@example.com', password }).expect(401);
      expect(spendTime).toHaveBeenCalledTimes(1);
      spendTime.mockRestore();
    });

    it('refuses a disabled account, and says why only to someone who knows the password', async () => {
      const { user, password } = await createUser(dataSource, {
        status: UserStatus.Disabled,
      });

      const right = await login({ email: user.email, password }).expect(403);
      const wrong = await login({
        email: user.email,
        password: 'wrong-pass-1',
      }).expect(401);

      expect(right.body).toMatchObject({ code: 'ACCOUNT_DISABLED' });
      expect(wrong.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect(right.headers['set-cookie']).toBeUndefined();
    });

    it('does not apply password-strength rules, so an old weak password still works', async () => {
      const { user } = await createUser(dataSource, { password: 'short' });

      await login({ email: user.email, password: 'short' }).expect(200);
    });

    it('rejects a missing or oversized password without checking it', async () => {
      const { user } = await createUser(dataSource);

      await login({ email: user.email }).expect(400);
      await login({ email: user.email, password: 'x'.repeat(129) }).expect(400);
    });

    it('is limited to 5 attempts a minute per address and email', async () => {
      const { user, password } = await createUser(dataSource);

      for (let attempt = 1; attempt <= 5; attempt++) {
        await login({ email: user.email, password: 'wrong-pass-1' }).expect(
          401,
        );
      }
      // The sixth is refused even with the right password: the limit counts attempts, not failures.
      const blocked = await login({ email: user.email, password }).expect(429);

      expect(blocked.body).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
      expect(blocked.headers['retry-after']).toBeDefined();
    });

    it('counts attempts per email, so guessing at one account does not lock out another', async () => {
      const { user: victim } = await createUser(dataSource);
      const { user: other, password } = await createUser(dataSource);
      for (let attempt = 1; attempt <= 5; attempt++) {
        await login({ email: victim.email, password: 'wrong-pass-1' }).expect(
          401,
        );
      }

      await login({ email: victim.email, password: 'wrong-pass-1' }).expect(
        429,
      );
      await login({ email: other.email, password }).expect(200);
    });
  });

  describe('POST /auth/refresh', () => {
    async function signedIn() {
      const { user, password } = await createUser(dataSource);
      return { user, ...(await logIn(app, { email: user.email, password })) };
    }

    it('swaps the refresh token for a new one and issues a new access token', async () => {
      const { user, refreshToken } = await signedIn();

      const response = await refresh(refreshToken).expect(200);

      expect(response.body).toEqual({
        accessToken: expect.any(String),
        expiresIn: 900,
        user: expect.objectContaining({ id: user.id, role: 'customer' }),
      });
      const rotated = refreshTokenFrom(response);
      expect(rotated).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(rotated).not.toBe(refreshToken);
      await http()
        .get(`${API}/auth/me`)
        .set('Authorization', bearer(response.body.accessToken))
        .expect(200);
    });

    it('chains the tokens in one family and marks the old one replaced', async () => {
      const { refreshToken } = await signedIn();

      const response = await refresh(refreshToken).expect(200);

      const rows = await dataSource.query(
        'SELECT id, family_id, token_hash, replaced_by_id, revoked_at FROM refresh_tokens',
      );
      expect(rows).toHaveLength(2);
      const old = rows.find(
        (r: { token_hash: string }) => r.token_hash === hashToken(refreshToken),
      );
      const next = rows.find(
        (r: { token_hash: string }) =>
          r.token_hash === hashToken(refreshTokenFrom(response)!),
      );
      expect(old.family_id).toBe(next.family_id);
      expect(old.replaced_by_id).toBe(next.id);
      expect(next.replaced_by_id).toBeNull();
      expect(next.revoked_at).toBeNull();
    });

    it('can be repeated for as long as each new token is used', async () => {
      let { refreshToken } = await signedIn();

      for (let i = 0; i < 4; i++) {
        const response = await refresh(refreshToken).expect(200);
        refreshToken = refreshTokenFrom(response)!;
      }

      const [{ count }] = await dataSource.query(
        'SELECT count(DISTINCT family_id)::int AS count FROM refresh_tokens',
      );
      expect(count).toBe(1);
    });

    it('answers 401 without a cookie, and with a cookie that is not a token', async () => {
      const none = await refresh().expect(401);
      const junk = await refresh('not-a-real-token').expect(401);

      for (const response of [none, junk]) {
        expect(response.body).toMatchObject({
          statusCode: 401,
          code: 'INVALID_REFRESH_TOKEN',
        });
        // and tells the browser to drop the cookie it just sent
        const [cleared] = response.headers['set-cookie'] as unknown as string[];
        expect(cleared).toMatch(/^fm_refresh=;/);
        expect(cleared).toContain('Expires=Thu, 01 Jan 1970');
      }
    });

    it('stops working after 7 days, to the second', async () => {
      const first = await signedIn();
      const second = await signedIn();
      const issuedAt = clock.now().getTime();
      const sevenDays = 7 * 24 * 60 * 60 * 1000;

      clock.set(new Date(issuedAt + sevenDays - 1000));
      await refresh(first.refreshToken).expect(200);

      clock.set(new Date(issuedAt + sevenDays));
      await refresh(second.refreshToken).expect(401);
    });

    it('treats a token that comes back after it was replaced as theft: the whole session is revoked', async () => {
      const { refreshToken: stolen } = await signedIn();
      const legitimate = await refresh(stolen).expect(200); // the owner refreshes first
      const newest = refreshTokenFrom(legitimate)!;

      // The thief replays the old token. They get nothing ...
      await refresh(stolen).expect(401);

      // ... and the owner's newest token no longer works either, so both must log in again.
      await refresh(newest).expect(401);
      const rows = await dataSource.query(
        'SELECT revoked_at FROM refresh_tokens',
      );
      expect(rows).toHaveLength(2);
      expect(
        rows.every((r: { revoked_at: Date | null }) => r.revoked_at !== null),
      ).toBe(true);
    });

    it('leaves the same user’s other sessions alone when one session is revoked', async () => {
      const { user, password } = await createUser(dataSource);
      const laptop = await logIn(app, { email: user.email, password });
      const phone = await logIn(app, { email: user.email, password });
      await refresh(laptop.refreshToken).expect(200);
      await refresh(laptop.refreshToken).expect(401); // reuse on the laptop's session

      await refresh(phone.refreshToken).expect(200);
    });

    it('sees the result of a rotation that is still in progress, because it waits for the row lock', async () => {
      // Two HTTP requests rarely overlap inside the database, so racing them cannot prove the lock
      // exists. This does, deterministically. A first rotation is paused half-way: it has replaced
      // the token but not yet committed. A second rotation then starts.
      //  - With the lock it waits at its first read, then sees the token already replaced: reuse.
      //  - Without it, it reads the token as still live, mints a second successor, and overwrites
      //    the first: two live sessions. (Its later UPDATE would also wait, which is why merely
      //    "being blocked" proves nothing; the outcome does.)
      const { refreshToken } = await signedIn();
      const rotations = app.get(RefreshTokenService);
      const firstRotation = dataSource.createQueryRunner();
      await firstRotation.connect();
      await firstRotation.startTransaction();

      try {
        const hash = hashToken(refreshToken);
        await firstRotation.query(
          'SELECT 1 FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE',
          [hash],
        );
        const [{ id: successor }] = await firstRotation.query(
          `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
           SELECT user_id, family_id, repeat('a', 64), expires_at
           FROM refresh_tokens WHERE token_hash = $1 RETURNING id`,
          [hash],
        );
        await firstRotation.query(
          'UPDATE refresh_tokens SET replaced_by_id = $1 WHERE token_hash = $2',
          [successor, hash],
        );

        const secondRotation = rotations.rotate(refreshToken, {});
        await new Promise((resolve) => setTimeout(resolve, 300)); // let it reach the database
        await firstRotation.commitTransaction();

        await expect(secondRotation).resolves.toEqual({ outcome: 'reused' });
        const [{ live }] = await dataSource.query(
          'SELECT count(*)::int AS live FROM refresh_tokens WHERE revoked_at IS NULL AND replaced_by_id IS NULL',
        );
        expect(live).toBe(0);
      } finally {
        if (firstRotation.isTransactionActive) {
          await firstRotation.rollbackTransaction();
        }
        await firstRotation.release();
      }
    });

    it('never produces two live sessions from one token used twice at once', async () => {
      const { refreshToken } = await signedIn();

      const responses = await Promise.all([
        refresh(refreshToken),
        refresh(refreshToken),
      ]);

      // One request rotates the token; the other arrives with a token that is already replaced.
      expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
      const [{ live }] = await dataSource.query(
        'SELECT count(*)::int AS live FROM refresh_tokens WHERE revoked_at IS NULL AND replaced_by_id IS NULL',
      );
      expect(live).toBe(0);
    });

    it('refuses a disabled account and ends its session', async () => {
      const { user, refreshToken } = await signedIn();
      await dataSource.query('UPDATE users SET status = $1 WHERE id = $2', [
        'disabled',
        user.id,
      ]);

      await refresh(refreshToken).expect(401);

      const [{ live }] = await dataSource.query(
        'SELECT count(*)::int AS live FROM refresh_tokens WHERE revoked_at IS NULL',
      );
      expect(live).toBe(0);
    });

    it('does not accept a token from the Authorization header or the body', async () => {
      const { refreshToken } = await signedIn();

      await http()
        .post(`${API}/auth/refresh`)
        .set('Authorization', bearer(refreshToken))
        .send({ refreshToken })
        .expect(401);
    });
  });

  describe('POST /auth/logout', () => {
    it('revokes the refresh token and clears the cookie', async () => {
      const { user, password } = await createUser(dataSource);
      const { accessToken, refreshToken } = await logIn(app, {
        email: user.email,
        password,
      });

      const response = await logout(accessToken, refreshToken).expect(204);

      const [cleared] = response.headers['set-cookie'] as unknown as string[];
      expect(cleared).toMatch(/^fm_refresh=;/);
      expect(cleared).toContain('Path=/api/v1/auth');
      const [row] = await dataSource.query(
        'SELECT revoked_at FROM refresh_tokens',
      );
      expect(row.revoked_at).not.toBeNull();
      await refresh(refreshToken).expect(401);
    });

    it('ends the session even after the token was rotated', async () => {
      const { user, password } = await createUser(dataSource);
      const first = await logIn(app, { email: user.email, password });
      const rotated = await refresh(first.refreshToken).expect(200);
      const second = refreshTokenFrom(rotated)!;

      await logout(rotated.body.accessToken, second).expect(204);

      await refresh(second).expect(401);
    });

    it('only ends the session it was asked to, not the same user’s other devices', async () => {
      const { user, password } = await createUser(dataSource);
      const laptop = await logIn(app, { email: user.email, password });
      const phone = await logIn(app, { email: user.email, password });

      await logout(laptop.accessToken, laptop.refreshToken).expect(204);

      await refresh(phone.refreshToken).expect(200);
    });

    it('succeeds when there is no cookie, or one that is already dead', async () => {
      const { user } = await createUser(dataSource);
      const accessToken = accessTokenFor(app, user);

      await logout(accessToken).expect(204);
      await logout(accessToken, 'not-a-real-token').expect(204);
    });

    it('needs an access token', async () => {
      const { user, password } = await createUser(dataSource);
      const { refreshToken } = await logIn(app, {
        email: user.email,
        password,
      });

      await http()
        .post(`${API}/auth/logout`)
        .set('Cookie', cookieHeader(refreshToken))
        .expect(401);
      await refresh(refreshToken).expect(200); // untouched
    });
  });

  describe('caching', () => {
    it('forbids browsers and proxies from storing anything the auth routes answer', async () => {
      const { user, password } = await createUser(dataSource);

      const loggedIn = await login({ email: user.email, password }).expect(200);
      const refreshed = await refresh(refreshTokenFrom(loggedIn)).expect(200);
      const me = await http()
        .get(`${API}/auth/me`)
        .set('Authorization', bearer(refreshed.body.accessToken))
        .expect(200);
      const refused = await login({
        email: user.email,
        password: 'wrong-pass-1',
      }).expect(401);

      for (const response of [loggedIn, refreshed, me, refused]) {
        expect(response.headers['cache-control']).toBe('no-store');
      }
    });

    it('leaves other routes to decide for themselves', async () => {
      const response = await http().get(`${API}/health`).expect(200);

      expect(response.headers['cache-control']).toBeUndefined();
    });
  });

  describe('GET /auth/me', () => {
    it('returns the signed-in account and nothing secret', async () => {
      const { user } = await createUser(dataSource, {
        email: 'sari@example.com',
        fullName: 'Sari Wulandari',
        whatsapp: '6285712345678',
      });

      const response = await http()
        .get(`${API}/auth/me`)
        .set('Authorization', bearer(accessTokenFor(app, user)))
        .expect(200);

      expect(response.body).toEqual({
        id: user.id,
        email: 'sari@example.com',
        fullName: 'Sari Wulandari',
        whatsapp: '6285712345678',
        role: 'customer',
      });
    });
  });

  describe('the whole journey', () => {
    it('registers, logs in, refreshes silently and logs out', async () => {
      // register
      await register(VALID_REGISTRATION).expect(201);

      // log in
      const loggedIn = await login({
        email: VALID_REGISTRATION.email,
        password: VALID_REGISTRATION.password,
      }).expect(200);
      const firstRefresh = refreshTokenFrom(loggedIn)!;
      await http()
        .get(`${API}/auth/me`)
        .set('Authorization', bearer(loggedIn.body.accessToken))
        .expect(200);

      // the access token is gone (a page reload): the cookie alone brings the session back
      const refreshed = await refresh(firstRefresh).expect(200);
      const secondRefresh = refreshTokenFrom(refreshed)!;
      await http()
        .get(`${API}/auth/me`)
        .set('Authorization', bearer(refreshed.body.accessToken))
        .expect(200);

      // log out: the session is over
      await logout(refreshed.body.accessToken, secondRefresh).expect(204);
      await refresh(secondRefresh).expect(401);
      await refresh(firstRefresh).expect(401);
    });
  });
});
