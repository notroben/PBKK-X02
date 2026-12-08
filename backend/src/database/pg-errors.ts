import { QueryFailedError } from 'typeorm';

/** PostgreSQL's error code for "this row would break a unique index". */
const UNIQUE_VIOLATION = '23505';
/** ...and for "this row points at a row that does not exist", or "that row is still pointed at". */
const FOREIGN_KEY_VIOLATION = '23503';
/** ...and for "this text holds a character I cannot read" (a NUL byte), in a text or a JSON value. */
const UNREADABLE_TEXT = ['22021', '22P05'];

interface PgDriverError {
  code?: string;
  constraint?: string;
}

function driverErrorOf(error: unknown): PgDriverError | undefined {
  if (!(error instanceof QueryFailedError)) return undefined;
  return error.driverError as PgDriverError | undefined;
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
  const driverError = driverErrorOf(error);
  if (driverError?.code !== UNIQUE_VIOLATION) return false;
  return constraint === undefined || driverError.constraint === constraint;
}

/**
 * True when `error` is a foreign-key violation, in either direction: inserting a row that points
 * at nothing, or deleting a row that something still points at. Deleting is how the catalogue
 * learns that a service or an add-on is in use (`409 IN_USE`).
 */
export function isForeignKeyViolation(error: unknown): boolean {
  return driverErrorOf(error)?.code === FOREIGN_KEY_VIOLATION;
}

/**
 * True when the database could not read a value it was given. Free text is cleaned before it gets
 * that far, but an address (a slug, a filter) is used as it came, and a NUL byte in one is the
 * client's mistake: the error filter answers `400`, not `500`.
 */
export function isUnreadableText(error: unknown): boolean {
  const code = driverErrorOf(error)?.code;
  return code !== undefined && UNREADABLE_TEXT.includes(code);
}
