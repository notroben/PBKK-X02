import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';

/**
 * Why a date cannot be booked. The month view never throws these (it only leaves such dates out or
 * labels them); they are for a quote or an order that names a date anyway, because a page can be
 * old or a request can be made by hand.
 */

/** Too soon, too far ahead, or already past: not in the booking window (design §3.5). */
export const dateOutOfRange = () =>
  new AppException(
    'DATE_OUT_OF_RANGE',
    'This date cannot be booked: it is too soon or too far ahead',
    HttpStatus.UNPROCESSABLE_ENTITY,
  );

/**
 * The day is full or closed. Both give this one answer, as they give one label in the calendar: a
 * visitor must not be able to tell a day that is busy from one the team closed (design §5.5).
 */
export const dateUnavailable = () =>
  new AppException(
    'DATE_UNAVAILABLE',
    'This date is no longer available',
    HttpStatus.CONFLICT,
  );
