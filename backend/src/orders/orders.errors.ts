import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';

/**
 * The orders' failures. Each has a stable `code`; the web app turns it into a Bahasa sentence
 * (frontend/src/i18n/id.ts), so the English `message` is only for developers.
 */

export const orderNotFound = () =>
  new AppException('ORDER_NOT_FOUND', 'Order not found', HttpStatus.NOT_FOUND);

/** A customer may cancel only an order that nothing has been paid on (design §5.3). */
export const orderNotCancellable = () =>
  new AppException(
    'ORDER_NOT_CANCELLABLE',
    'This order can no longer be cancelled: it is not waiting for payment, or a payment was already made',
    HttpStatus.CONFLICT,
  );

/** The most orders one customer may place in an hour (design §6.5). A bound on abuse, not on real use. */
export const tooManyOrders = () =>
  new AppException(
    'TOO_MANY_REQUESTS',
    'Too many orders placed in the last hour; try again later',
    HttpStatus.TOO_MANY_REQUESTS,
  );

export const invalidDateRange = () =>
  new AppException(
    'INVALID_DATE_RANGE',
    'The start of the range must not be after its end',
    HttpStatus.BAD_REQUEST,
  );
