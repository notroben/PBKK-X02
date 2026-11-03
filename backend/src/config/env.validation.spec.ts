import {
  databaseNameFrom,
  isTestDatabase,
  NodeEnv,
  validateEnv,
} from './env.validation';

const DEV_URL = 'postgres://fotompel:fotompel@localhost:5433/fotompel';
const TEST_URL = 'postgres://fotompel:fotompel@localhost:5434/fotompel_test';
const SECRET = 'a-secret-that-is-at-least-32-characters-long';

/** The two settings that have no default. */
const REQUIRED = { DATABASE_URL: DEV_URL, JWT_SECRET: SECRET };

describe('validateEnv', () => {
  it('fills in a default for everything except DATABASE_URL and JWT_SECRET', () => {
    const env = validateEnv(REQUIRED);

    expect(env).toMatchObject({
      NODE_ENV: NodeEnv.Development,
      PORT: 3000,
      DATABASE_URL: DEV_URL,
      CORS_ORIGINS: ['http://localhost:5173'],
      SWAGGER_ENABLED: true,
      THROTTLE_TTL_MS: 60_000,
      THROTTLE_LIMIT: 100,
      JWT_SECRET: SECRET,
      JWT_ACCESS_TTL: '15m',
      JWT_REFRESH_TTL: '7d',
      MIN_LEAD_DAYS: 1,
      MAX_HORIZON_DAYS: 365,
    });
  });

  it('converts the strings an environment provides into numbers, booleans and lists', () => {
    const env = validateEnv({
      ...REQUIRED,
      PORT: '4000',
      SWAGGER_ENABLED: 'false',
      THROTTLE_LIMIT: '5',
      MIN_LEAD_DAYS: '2',
      MAX_HORIZON_DAYS: '180',
      CORS_ORIGINS: 'http://localhost:5173, https://fotompel.example',
    });

    expect(env.PORT).toBe(4000);
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.THROTTLE_LIMIT).toBe(5);
    expect(env.MIN_LEAD_DAYS).toBe(2);
    expect(env.MAX_HORIZON_DAYS).toBe(180);
    expect(env.CORS_ORIGINS).toEqual([
      'http://localhost:5173',
      'https://fotompel.example',
    ]);
  });

  it('stops with a readable message when DATABASE_URL is missing', () => {
    expect(() => validateEnv({ JWT_SECRET: SECRET })).toThrow(
      /Invalid environment configuration:[\s\S]*DATABASE_URL must be a postgres:\/\//,
    );
  });

  describe('JWT_SECRET', () => {
    it('is required, and the message says how to generate one', () => {
      expect(() => validateEnv({ DATABASE_URL: DEV_URL })).toThrow(
        /JWT_SECRET is required[\s\S]*randomBytes/,
      );
    });

    it('must be at least 32 characters', () => {
      expect(() =>
        validateEnv({ ...REQUIRED, JWT_SECRET: 'x'.repeat(31) }),
      ).toThrow(/JWT_SECRET/);
      expect(() =>
        validateEnv({ ...REQUIRED, JWT_SECRET: 'x'.repeat(32) }),
      ).not.toThrow();
    });

    it('is not echoed back in the error', () => {
      let message = '';
      try {
        validateEnv({ ...REQUIRED, JWT_SECRET: 'too-short-secret' });
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).not.toContain('too-short-secret');
    });
  });

  it.each([
    ['a port that is not a number', { PORT: 'abc' }, /PORT/],
    ['a port out of range', { PORT: '70000' }, /PORT/],
    ['an unknown NODE_ENV', { NODE_ENV: 'staging' }, /NODE_ENV/],
    [
      'a boolean that is neither true nor false',
      { SWAGGER_ENABLED: 'yes' },
      /SWAGGER_ENABLED/,
    ],
    [
      'a CORS origin with a trailing slash',
      { CORS_ORIGINS: 'http://localhost:5173/' },
      /CORS_ORIGINS/,
    ],
    ['an empty CORS list', { CORS_ORIGINS: ' , ' }, /CORS_ORIGINS/],
    ['a rate limit of zero', { THROTTLE_LIMIT: '0' }, /THROTTLE_LIMIT/],
    [
      'an access lifetime without a unit',
      { JWT_ACCESS_TTL: '15' },
      /JWT_ACCESS_TTL/,
    ],
    [
      'a refresh lifetime in weeks',
      { JWT_REFRESH_TTL: '1w' },
      /JWT_REFRESH_TTL/,
    ],
    ['a negative lead time', { MIN_LEAD_DAYS: '-1' }, /MIN_LEAD_DAYS/],
    [
      'a lead time that is not whole',
      { MIN_LEAD_DAYS: '1.5' },
      /MIN_LEAD_DAYS/,
    ],
    [
      'a lead time of more than a year',
      { MIN_LEAD_DAYS: '366' },
      /MIN_LEAD_DAYS/,
    ],
    [
      'a booking horizon of zero days',
      { MAX_HORIZON_DAYS: '0' },
      /MAX_HORIZON_DAYS/,
    ],
    [
      'a horizon that is not a number',
      { MAX_HORIZON_DAYS: 'a year' },
      /MAX_HORIZON_DAYS/,
    ],
    [
      'a horizon of more than three years',
      { MAX_HORIZON_DAYS: '1096' },
      /MAX_HORIZON_DAYS/,
    ],
  ])('rejects %s', (_name, overrides, expected) => {
    expect(() => validateEnv({ ...REQUIRED, ...overrides })).toThrow(expected);
  });

  describe('the booking window', () => {
    it('accepts a lead time equal to the horizon, which leaves exactly one date', () => {
      expect(() =>
        validateEnv({ ...REQUIRED, MIN_LEAD_DAYS: '7', MAX_HORIZON_DAYS: '7' }),
      ).not.toThrow();
    });

    it('accepts a lead time of zero, which allows booking today', () => {
      expect(
        validateEnv({ ...REQUIRED, MIN_LEAD_DAYS: '0' }).MIN_LEAD_DAYS,
      ).toBe(0);
    });

    it('refuses a horizon shorter than the lead time, and says which two settings disagree', () => {
      let message = '';
      try {
        validateEnv({
          ...REQUIRED,
          MIN_LEAD_DAYS: '10',
          MAX_HORIZON_DAYS: '5',
        });
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toContain('MAX_HORIZON_DAYS (5)');
      expect(message).toContain('MIN_LEAD_DAYS (10)');
    });
  });

  it('reports every problem at once, not just the first', () => {
    let message = '';
    try {
      validateEnv({ PORT: 'abc', THROTTLE_LIMIT: '0' });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('PORT');
    expect(message).toContain('THROTTLE_LIMIT');
    expect(message).toContain('DATABASE_URL');
    expect(message).toContain('JWT_SECRET');
  });

  describe('the test database guard', () => {
    it('lets NODE_ENV=test use a database named *_test', () => {
      expect(() =>
        validateEnv({ ...REQUIRED, NODE_ENV: 'test', DATABASE_URL: TEST_URL }),
      ).not.toThrow();
    });

    it('refuses NODE_ENV=test on any other database, and names it without printing the password', () => {
      let message = '';
      try {
        validateEnv({ ...REQUIRED, NODE_ENV: 'test' });
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toContain('"_test"');
      expect(message).toContain('"fotompel"');
      expect(message).not.toContain('fotompel:fotompel@');
    });

    it('does not apply outside tests', () => {
      expect(() =>
        validateEnv({ ...REQUIRED, NODE_ENV: 'production' }),
      ).not.toThrow();
    });
  });
});

describe('databaseNameFrom', () => {
  it.each([
    [DEV_URL, 'fotompel'],
    [TEST_URL, 'fotompel_test'],
    ['postgres://u:p@host:5432/some_db?sslmode=disable', 'some_db'],
    ['not a url', ''],
  ])('reads the name from %s', (url, expected) => {
    expect(databaseNameFrom(url)).toBe(expected);
  });
});

describe('isTestDatabase', () => {
  it('is true only for names ending in _test', () => {
    expect(isTestDatabase(TEST_URL)).toBe(true);
    expect(isTestDatabase(DEV_URL)).toBe(false);
    expect(isTestDatabase('postgres://u:p@host/postgres')).toBe(false);
    expect(isTestDatabase('garbage')).toBe(false);
  });
});
