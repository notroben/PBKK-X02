import 'reflect-metadata'; // class-transformer's decorators read it, so this file must not rely on Nest loading it first
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  validateSync,
  type ValidationError,
} from 'class-validator';
import { DURATION_PATTERN } from '../common/utils/duration';
import { MAX_PRICE } from '../common/utils/money';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

const GENERATE_SECRET_COMMAND = `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`;

/** "true" and "false" are the only booleans an environment variable can spell. Anything else is left alone so @IsBoolean() rejects it. */
function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

/** Turns "a, b" into ["a", "b"]. */
function toList({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/**
 * Every environment variable the backend reads. Defaults live here, so `.env` only needs the values
 * that differ. A bad value stops the app at startup with a readable message instead of failing later.
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @Matches(/^postgres(ql)?:\/\/\S+$/, {
    message: 'DATABASE_URL must be a postgres:// connection URL',
  })
  DATABASE_URL: string;

  @Transform(toList)
  @IsArray()
  @ArrayNotEmpty()
  @Matches(/^https?:\/\/[^\s/]+$/, {
    each: true,
    message:
      'each CORS_ORIGINS entry must look like http://localhost:5173 (no path, no trailing slash)',
  })
  CORS_ORIGINS: string[] = ['http://localhost:5173'];

  @Transform(toBoolean)
  @IsBoolean()
  SWAGGER_ENABLED: boolean = true;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  THROTTLE_TTL_MS: number = 60_000;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  THROTTLE_LIMIT: number = 100;

  /** Signs access tokens. No default on purpose: a guessable secret would let anyone mint a token. */
  @MinLength(32, {
    message: `JWT_SECRET is required and must be at least 32 characters; generate one with: ${GENERATE_SECRET_COMMAND}`,
  })
  JWT_SECRET: string;

  @Matches(DURATION_PATTERN, {
    message:
      'JWT_ACCESS_TTL must be a number and a unit (s, m, h, d), such as 15m',
  })
  JWT_ACCESS_TTL: string = '15m';

  @Matches(DURATION_PATTERN, {
    message:
      'JWT_REFRESH_TTL must be a number and a unit (s, m, h, d), such as 7d',
  })
  JWT_REFRESH_TTL: string = '7d';

  /**
   * The earliest event date a customer may book is this many days from today in Jakarta (1 means
   * tomorrow, 0 means today). The team needs time to prepare an event.
   */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  MIN_LEAD_DAYS: number = 1;

  /** The latest event date a customer may book is this many days from today in Jakarta. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1095)
  MAX_HORIZON_DAYS: number = 365;

  /**
   * Verified payments that reach this many rupiah (or the whole price, when that is less) lock the
   * date. It is the deposit, "DP" (design §5.2).
   */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PRICE)
  DP_MINIMUM: number = 500_000;

  /**
   * The balance is due this many days before the event (H-3), and an event closer than that cannot
   * be paid in two parts: it is paid in full (design §5.2).
   */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  BALANCE_DUE_DAYS: number = 3;

  /** How long an order stays open for payment, in hours, counted from when it was placed. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(720)
  ORDER_VALID_HOURS: number = 48;

  /**
   * How many payment proofs of one order may wait for a decision at the same time. A bound on
   * abuse (someone attaching proof after proof), far above what a real customer needs.
   */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  MAX_PENDING_PROOFS_PER_ORDER: number = 3;

  /**
   * The folder uploaded files are kept in (`private/` below it holds payment proofs). A relative
   * path is counted from where the API is started, which is `backend/` for `pnpm start:dev`. It is
   * git-ignored, and `private/` is never served as static files (design §6.4).
   */
  @IsString()
  @MinLength(1)
  STORAGE_DIR: string = './storage';

  /**
   * Who the invoices come from and where to pay. Fictional by default: the real details are the
   * business's to set in `.env`, and never belong in the repository (design R14).
   */
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  COMPANY_NAME: string = 'FotoMpel';

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  COMPANY_ADDRESS: string = 'Jl. Contoh No. 1, Surabaya';

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  COMPANY_BANK_NAME: string = 'Bank Contoh';

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  COMPANY_BANK_ACCOUNT: string = '0000 0000 00';

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  COMPANY_BANK_HOLDER: string = 'FotoMpel (contoh)';

  /** The mail server the outbox sends through. Development uses Mailpit from docker-compose.yml. */
  @IsString()
  @MinLength(1)
  SMTP_HOST: string = 'localhost';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT: number = 1025;

  /** The "From" of every email. */
  @IsString()
  @MinLength(3)
  MAIL_FROM: string = 'FotoMpel <no-reply@fotompel.test>';

  /** Where the web app lives, for the links in emails. No trailing slash. */
  @Matches(/^https?:\/\/[^\s/]+$/, {
    message:
      'APP_URL must look like http://localhost:5173 (no path, no trailing slash)',
  })
  APP_URL: string = 'http://localhost:5173';
}

/** The database name in a postgres URL, or "" when the URL cannot be parsed. */
export function databaseNameFrom(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.slice(1));
  } catch {
    return '';
  }
}

/** Tests wipe tables between cases, so they may only ever touch a database named `*_test`. */
export function isTestDatabase(url: string): boolean {
  return databaseNameFrom(url).endsWith('_test');
}

function messagesOf(error: ValidationError): string[] {
  return Object.values(error.constraints ?? {});
}

/**
 * Passed to ConfigModule as `validate`. Receives every variable (from `.env` and the process),
 * returns the typed, defaulted copy that ConfigService hands out, and throws on the first bad run.
 */
export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, config, {
    exposeDefaultValues: true,
  });
  const problems = validateSync(env).flatMap(messagesOf);

  // The safety rule that keeps a developer's data out of the test runner's reach.
  const databaseIsValid = !problems.some((p) => p.startsWith('DATABASE_URL'));
  if (
    env.NODE_ENV === NodeEnv.Test &&
    databaseIsValid &&
    !isTestDatabase(env.DATABASE_URL)
  ) {
    problems.push(
      `DATABASE_URL: tests only run against a database whose name ends in "_test", not "${databaseNameFrom(env.DATABASE_URL)}"`,
    );
  }

  // Each setting can be fine on its own and still leave no date to book. (A value that is not a
  // number was already reported above; comparing it would only add noise.)
  if (env.MAX_HORIZON_DAYS < env.MIN_LEAD_DAYS) {
    problems.push(
      `MAX_HORIZON_DAYS (${env.MAX_HORIZON_DAYS}) must not be smaller than MIN_LEAD_DAYS (${env.MIN_LEAD_DAYS}), or no date could be booked`,
    );
  }

  if (problems.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    );
  }
  return env;
}
