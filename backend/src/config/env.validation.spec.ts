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
    ['a CORS wildcard', { CORS_ORIGINS: '*' }, /CORS_ORIGINS/],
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

  describe('the rules of pricing and orders, the invoice and the mail', () => {
    it('come with the defaults of the design (§3.5), and fictional company details', () => {
      expect(validateEnv(REQUIRED)).toMatchObject({
        DP_MINIMUM: 500_000,
        BALANCE_DUE_DAYS: 3,
        ORDER_VALID_HOURS: 48,
        COMPANY_NAME: 'FotoMpel',
        COMPANY_ADDRESS: 'Jl. Contoh No. 1, Surabaya',
        COMPANY_BANK_NAME: 'Bank Contoh',
        COMPANY_BANK_ACCOUNT: '0000 0000 00',
        COMPANY_BANK_HOLDER: 'FotoMpel (contoh)',
        SMTP_HOST: 'localhost',
        SMTP_PORT: 1025,
        MAIL_FROM: 'FotoMpel <no-reply@fotompel.test>',
        APP_URL: 'http://localhost:5173',
      });
    });

    it('take other values from the environment', () => {
      const env = validateEnv({
        ...REQUIRED,
        DP_MINIMUM: '300000',
        BALANCE_DUE_DAYS: '7',
        ORDER_VALID_HOURS: '24',
        SMTP_PORT: '2525',
        APP_URL: 'https://fotompel.example',
      });

      expect(env).toMatchObject({
        DP_MINIMUM: 300_000,
        BALANCE_DUE_DAYS: 7,
        ORDER_VALID_HOURS: 24,
        SMTP_PORT: 2525,
        APP_URL: 'https://fotompel.example',
      });
    });

    it.each([
      ['a deposit of zero', { DP_MINIMUM: '0' }, /DP_MINIMUM/],
      ['a deposit that is not whole', { DP_MINIMUM: '500000.5' }, /DP_MINIMUM/],
      [
        'a deposit above the largest price',
        { DP_MINIMUM: '1000000001' },
        /DP_MINIMUM/,
      ],
      [
        'no days before the event for the balance',
        { BALANCE_DUE_DAYS: '0' },
        /BALANCE_DUE_DAYS/,
      ],
      [
        'a balance due more than two months ahead',
        { BALANCE_DUE_DAYS: '61' },
        /BALANCE_DUE_DAYS/,
      ],
      [
        'an order that is open for no hours',
        { ORDER_VALID_HOURS: '0' },
        /ORDER_VALID_HOURS/,
      ],
      [
        'an order open for more than a month',
        { ORDER_VALID_HOURS: '721' },
        /ORDER_VALID_HOURS/,
      ],
      ['a mail port that is not a number', { SMTP_PORT: 'smtp' }, /SMTP_PORT/],
      ['a mail port out of range', { SMTP_PORT: '70000' }, /SMTP_PORT/],
      [
        'an app address with a trailing slash',
        { APP_URL: 'http://localhost:5173/' },
        /APP_URL/,
      ],
      [
        'an app address with a path',
        { APP_URL: 'http://localhost:5173/app' },
        /APP_URL/,
      ],
      ['an empty company name', { COMPANY_NAME: '' }, /COMPANY_NAME/],
      [
        'an empty bank account',
        { COMPANY_BANK_ACCOUNT: '' },
        /COMPANY_BANK_ACCOUNT/,
      ],
      ['an empty sender', { MAIL_FROM: '' }, /MAIL_FROM/],
    ])('refuse %s', (_name, overrides, expected) => {
      expect(() => validateEnv({ ...REQUIRED, ...overrides })).toThrow(
        expected,
      );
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
