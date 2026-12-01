import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/exceptions/app.exception';

/**
 * The payments' failures. Each has a stable `code`; the web app turns it into a Bahasa sentence
 * (frontend/src/i18n/id.ts), so the English `message` is only for developers.
 */

export const paymentNotFound = () =>
  new AppException(
    'PAYMENT_NOT_FOUND',
    'Payment not found',
    HttpStatus.NOT_FOUND,
  );

/** The payment has no proof file (staff may record a payment without one). */
export const proofNotFound = () =>
  new AppException(
    'PROOF_NOT_FOUND',
    'This payment has no proof',
    HttpStatus.NOT_FOUND,
  );

/** Only an order that is still waiting for money can be paid: not a cancelled, expired or fully paid one. */
export const orderNotPayable = () =>
  new AppException(
    'ORDER_NOT_PAYABLE',
    'This order cannot receive a payment: it is cancelled, expired or already paid',
    HttpStatus.CONFLICT,
  );

/** A payment is decided once. Approving or rejecting it a second time is refused, so a double click is safe. */
export const paymentNotPending = () =>
  new AppException(
    'PAYMENT_NOT_PENDING',
    'This payment has already been decided',
    HttpStatus.CONFLICT,
  );

/** Only money that was counted can be taken back: a pending proof is rejected instead. */
export const paymentNotSettled = () =>
  new AppException(
    'PAYMENT_NOT_SETTLED',
    'Only an accepted payment can be voided',
    HttpStatus.CONFLICT,
  );

/** Payments are voided newest first, so that every invoice that stays valid is still true. */
export const paymentNotLatest = () =>
  new AppException(
    'PAYMENT_NOT_LATEST',
    'A newer payment of this order must be voided first',
    HttpStatus.CONFLICT,
  );

export const amountExceedsBalance = (balance: number) =>
  new AppException(
    'AMOUNT_EXCEEDS_BALANCE',
    'The amount is more than what is still unpaid on this order',
    HttpStatus.UNPROCESSABLE_ENTITY,
    { balance },
  );

export const paidOnInFuture = () =>
  new AppException(
    'PAID_ON_IN_FUTURE',
    'The payment date cannot be in the future',
    HttpStatus.UNPROCESSABLE_ENTITY,
  );

/** Money cannot have been sent for an order before the order existed. */
export const paidOnBeforeOrder = () =>
  new AppException(
    'PAID_ON_BEFORE_ORDER',
    'The payment date cannot be before the day the order was placed',
    HttpStatus.UNPROCESSABLE_ENTITY,
  );

export const tooManyPendingProofs = (limit: number) =>
  new AppException(
    'TOO_MANY_PENDING_PROOFS',
    'Proofs of this order are already waiting to be checked; wait for a decision',
    HttpStatus.CONFLICT,
    { limit },
  );

/** One customer's uploads an hour (design §6.5). Counted in the database, like the order limit. */
export const tooManyUploads = () =>
  new AppException(
    'TOO_MANY_REQUESTS',
    'Too many proofs uploaded in the last hour; try again later',
    HttpStatus.TOO_MANY_REQUESTS,
  );
