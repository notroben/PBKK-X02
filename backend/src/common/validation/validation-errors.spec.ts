import { HttpStatus } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { AppException } from '../exceptions/app.exception';
import {
  constraintToCode,
  flattenValidationErrors,
  validationExceptionFactory,
} from './validation-errors';

/** class-validator's errors are plain objects; this builds one without the fields we never read. */
function error(
  property: string,
  constraints?: Record<string, string>,
  children?: ValidationError[],
): ValidationError {
  return { property, constraints, children };
}

describe('constraintToCode', () => {
  it.each([
    ['isEmail', 'IS_EMAIL'],
    ['minLength', 'MIN_LENGTH'],
    ['isNotEmpty', 'IS_NOT_EMPTY'],
    ['min', 'MIN'],
    ['isISO8601', 'IS_ISO8601'],
  ])('turns the constraint %s into %s', (constraint, code) => {
    expect(constraintToCode(constraint)).toBe(code);
  });

  it('keeps a name that is already a code, such as a custom validator', () => {
    expect(constraintToCode('INVALID_WHATSAPP')).toBe('INVALID_WHATSAPP');
  });

  it('names the whitelist rule UNKNOWN_FIELD', () => {
    expect(constraintToCode('whitelistValidation')).toBe('UNKNOWN_FIELD');
  });
});

describe('flattenValidationErrors', () => {
  it('returns one entry per broken rule', () => {
    const result = flattenValidationErrors([
      error('email', {
        isEmail: 'email must be an email',
        isNotEmpty: 'email should not be empty',
      }),
      error('quantity', { min: 'quantity must not be less than 1' }),
    ]);

    expect(result).toEqual([
      { field: 'email', code: 'IS_EMAIL', message: 'email must be an email' },
      {
        field: 'email',
        code: 'IS_NOT_EMPTY',
        message: 'email should not be empty',
      },
      {
        field: 'quantity',
        code: 'MIN',
        message: 'quantity must not be less than 1',
      },
    ]);
  });

  it('gives nested fields a dotted path', () => {
    const result = flattenValidationErrors([
      error('addons', undefined, [
        error('0', undefined, [
          error('qty', { min: 'qty must not be less than 1' }),
        ]),
      ]),
    ]);

    expect(result).toEqual([
      {
        field: 'addons.0.qty',
        code: 'MIN',
        message: 'qty must not be less than 1',
      },
    ]);
  });

  it('returns nothing when there is nothing wrong', () => {
    expect(flattenValidationErrors([])).toEqual([]);
  });
});

describe('validationExceptionFactory', () => {
  it('builds a 400 VALIDATION_FAILED exception carrying the flattened errors', () => {
    const exception = validationExceptionFactory([
      error('email', { isEmail: 'email must be an email' }),
    ]);

    expect(exception).toBeInstanceOf(AppException);
    expect(exception.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(exception.code).toBe('VALIDATION_FAILED');
    expect(exception.details).toEqual([
      { field: 'email', code: 'IS_EMAIL', message: 'email must be an email' },
    ]);
  });
});
