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

/**
 * What *staff* are told when a payment cannot lock its day (design §5.4). Unlike the two above
 * these are specific, because the person approving the payment needs to know what to do: the day
 * was taken by someone whose payment was verified first, or the team closed it.
 */
export const dateTaken = () =>
  new AppException(
    'DATE_TAKEN',
    'Another order has already taken the last place on this date',
    HttpStatus.CONFLICT,
  );

export const dateClosed = () =>
  new AppException(
    'DATE_CLOSED',
    'This date has been closed by the team',
    HttpStatus.CONFLICT,
  );
