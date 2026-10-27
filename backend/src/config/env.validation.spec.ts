import {
  databaseNameFrom,
  isTestDatabase,
  NodeEnv,
  validateEnv,
} from './env.validation';

const DEV_URL = 'postgres://fotompel:fotompel@localhost:5433/fotompel';
const TEST_URL = 'postgres://fotompel:fotompel@localhost:5434/fotompel_test';

describe('validateEnv', () => {
  it('fills in a default for everything except DATABASE_URL', () => {
    const env = validateEnv({ DATABASE_URL: DEV_URL });

    expect(env).toMatchObject({
      NODE_ENV: NodeEnv.Development,
      PORT: 3000,
      DATABASE_URL: DEV_URL,
      CORS_ORIGINS: ['http://localhost:5173'],
      SWAGGER_ENABLED: true,
      THROTTLE_TTL_MS: 60_000,
      THROTTLE_LIMIT: 100,
    });
  });

  it('converts the strings an environment provides into numbers, booleans and lists', () => {
    const env = validateEnv({
      DATABASE_URL: DEV_URL,
      PORT: '4000',
      SWAGGER_ENABLED: 'false',
      THROTTLE_LIMIT: '5',
      CORS_ORIGINS: 'http://localhost:5173, https://fotompel.example',
    });

    expect(env.PORT).toBe(4000);
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.THROTTLE_LIMIT).toBe(5);
    expect(env.CORS_ORIGINS).toEqual([
      'http://localhost:5173',
      'https://fotompel.example',
    ]);
  });

  it('stops with a readable message when DATABASE_URL is missing', () => {
    expect(() => validateEnv({})).toThrow(
      /Invalid environment configuration:[\s\S]*DATABASE_URL must be a postgres:\/\//,
    );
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
  ])('rejects %s', (_name, overrides, expected) => {
    expect(() => validateEnv({ DATABASE_URL: DEV_URL, ...overrides })).toThrow(
      expected,
    );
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
  });

  describe('the test database guard', () => {
    it('lets NODE_ENV=test use a database named *_test', () => {
      expect(() =>
        validateEnv({ NODE_ENV: 'test', DATABASE_URL: TEST_URL }),
      ).not.toThrow();
    });

    it('refuses NODE_ENV=test on any other database, and names it without printing the password', () => {
      let message = '';
      try {
        validateEnv({ NODE_ENV: 'test', DATABASE_URL: DEV_URL });
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toContain('"_test"');
      expect(message).toContain('"fotompel"');
      expect(message).not.toContain('fotompel:fotompel@');
    });

    it('does not apply outside tests', () => {
      expect(() =>
        validateEnv({ NODE_ENV: 'production', DATABASE_URL: DEV_URL }),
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
