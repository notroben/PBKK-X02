import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';

/**
 * Why a selection cannot be priced. Each rule has a code of its own, so the web app can tell the
 * customer *which* rule they broke and not just that something is wrong (design §5.2). They are
 * `422`: the request is well formed, but the business does not allow it.
 */

/** The package is switched off. A package that does not exist is a `404` from the catalogue. */
export const packageNotAvailable = () =>
  new AppException(
    'PACKAGE_NOT_AVAILABLE',
    'This package is not available',
    HttpStatus.UNPROCESSABLE_ENTITY,
  );

/** Unknown, switched off, or not offered with this service: the customer cannot tell which, and does not need to. */
export const addonNotAllowed = (addon: string) =>
  new AppException(
    'ADDON_NOT_ALLOWED',
    `The add-on "${addon}" is not offered with this service`,
    HttpStatus.UNPROCESSABLE_ENTITY,
    { addon },
  );

export const addonNeedsTopTier = (addon: string) =>
  new AppException(
    'ADDON_NEEDS_TOP_TIER',
    `The add-on "${addon}" is offered only with the top package`,
    HttpStatus.UNPROCESSABLE_ENTITY,
    { addon },
  );

/** `limit` is the most the customer may take of it, so the message can say so. */
export const addonQtyExceeded = (addon: string, limit: number) =>
  new AppException(
    'ADDON_QTY_EXCEEDED',
    `At most ${limit} of the add-on "${addon}" can be taken`,
    HttpStatus.UNPROCESSABLE_ENTITY,
    { addon, limit },
  );

/** A quantity must be a whole number of at least one. The request's own checks catch this first; it is repeated here so the rule does not depend on them. */
export const addonQtyInvalid = (addon: string) =>
  new AppException(
    'ADDON_QTY_INVALID',
    `The quantity of the add-on "${addon}" must be a whole number of at least 1`,
    HttpStatus.UNPROCESSABLE_ENTITY,
    { addon },
  );

/** The same add-on listed twice would let a customer get round its limit by splitting the quantity. */
export const addonDuplicated = (addon: string) =>
  new AppException(
    'ADDON_DUPLICATED',
    `The add-on "${addon}" is listed more than once`,
    HttpStatus.UNPROCESSABLE_ENTITY,
    { addon },
  );

/** A deposit needs time to pay the rest, and a date to count that time from. */
export const dpNotAllowed = () =>
  new AppException(
    'DP_NOT_ALLOWED',
    'A deposit is only possible for events far enough ahead; this one must be paid in full',
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
