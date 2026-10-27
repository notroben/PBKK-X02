import 'reflect-metadata'; // class-transformer's decorators read it, so this file must not rely on Nest loading it first
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  Matches,
  Max,
  Min,
  validateSync,
  type ValidationError,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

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

  if (problems.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    );
  }
  return env;
}
