import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';

/**
 * Every authentication failure is deliberately vague: the response never says whether the
 * email exists, whether a token was forged or merely expired, or whether an account is disabled.
 * What went wrong is for the server's own records, not for whoever is knocking.
 */

/** No token, or one that does not check out. */
export const unauthenticated = () =>
  new AppException(
    'UNAUTHORIZED',
    'Authentication required',
    HttpStatus.UNAUTHORIZED,
  );

/** Signed in, but the role does not allow this route. */
export const forbidden = () =>
  new AppException(
    'FORBIDDEN',
    'You do not have permission to do this',
    HttpStatus.FORBIDDEN,
  );

export const invalidCredentials = () =>
  new AppException(
    'INVALID_CREDENTIALS',
    'Invalid email or password',
    HttpStatus.UNAUTHORIZED,
  );

/** Missing, unknown, expired, revoked and reused refresh tokens all look the same from outside. */
export const invalidRefreshToken = () =>
  new AppException(
    'INVALID_REFRESH_TOKEN',
    'Invalid refresh token',
    HttpStatus.UNAUTHORIZED,
  );
