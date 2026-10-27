import { HttpStatus } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { AppException } from '../exceptions/app.exception';

/** One broken rule on one field, as the API reports it. */
export interface FieldError {
  field: string;
  code: string;
  message: string;
}

/**
 * Turns class-validator's constraint names (`isEmail`, `minLength`) into the SCREAMING_SNAKE codes
 * the UI translates (`IS_EMAIL`, `MIN_LENGTH`). A name that is already a code, such as a custom
 * validator's `INVALID_WHATSAPP`, is kept as it is.
 */
export function constraintToCode(constraint: string): string {
  if (constraint === 'whitelistValidation') return 'UNKNOWN_FIELD';
  if (/^[A-Z0-9_]+$/.test(constraint)) return constraint;
  return constraint.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

/** Flattens class-validator's tree of errors into one entry per broken rule, with dotted field paths. */
export function flattenValidationErrors(
  errors: ValidationError[],
  parentPath = '',
): FieldError[] {
  return errors.flatMap((error) => {
    const field = parentPath
      ? `${parentPath}.${error.property}`
      : error.property;
    const own = Object.entries(error.constraints ?? {}).map(
      ([constraint, message]) => ({
        field,
        code: constraintToCode(constraint),
        message,
      }),
    );
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}

/** Handed to ValidationPipe as `exceptionFactory`, so validation failures use the same error shape as everything else. */
export function validationExceptionFactory(
  errors: ValidationError[],
): AppException {
  return new AppException(
    'VALIDATION_FAILED',
    'Validation failed',
    HttpStatus.BAD_REQUEST,
    flattenValidationErrors(errors),
  );
}
