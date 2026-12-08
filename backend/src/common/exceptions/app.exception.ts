import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * A domain error. Besides the HTTP status it carries a stable, machine-readable `code`
 * (for example DATE_TAKEN). The English `message` is for developers; the UI looks the
 * `code` up and shows an Indonesian sentence instead.
 */
export class AppException extends HttpException {
  constructor(
    readonly code: string,
    message: string,
    status: HttpStatus,
    readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

/** A request that no rule of ours can even look at: too deeply nested, or text the database cannot read. */
export const malformedInput = () =>
  new AppException(
    'MALFORMED_INPUT',
    'The request contains characters or a structure that cannot be accepted',
    HttpStatus.BAD_REQUEST,
  );
