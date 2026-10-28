import { QueryFailedError } from 'typeorm';

/** PostgreSQL's error code for "this row would break a unique index". */
const UNIQUE_VIOLATION = '23505';

interface PgDriverError {
  code?: string;
  constraint?: string;
}

/**
 * True when `error` is a unique-index violation, optionally on one named index. Services use it
 * to turn a lost race ("someone registered that email a millisecond earlier") into a proper
 * 409 instead of a 500: the database is the authority on uniqueness, a pre-check is not.
 */
export function isUniqueViolation(
  error: unknown,
  constraint?: string,
): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as PgDriverError | undefined;
  if (driverError?.code !== UNIQUE_VIOLATION) return false;
  return constraint === undefined || driverError.constraint === constraint;
}
