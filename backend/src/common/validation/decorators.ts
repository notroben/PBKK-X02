import { Transform } from 'class-transformer';
import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isValidWhatsapp, normaliseWhatsapp } from '../utils/phone';

/**
 * Builds a validator whose failure is reported under its own stable code. class-validator names a
 * failed rule after its decorator (`isEmail`); passing a SCREAMING_SNAKE name here makes the API
 * answer `INVALID_WHATSAPP` instead, which the UI translates (see constraintToCode).
 */
function createValidator(
  code: string,
  message: string,
  isValid: (value: unknown) => boolean,
) {
  return (validationOptions?: ValidationOptions): PropertyDecorator =>
    (target, propertyKey) => {
      registerDecorator({
        name: code,
        target: target.constructor,
        propertyName: String(propertyKey),
        options: { message, ...validationOptions },
        validator: { validate: (value: unknown) => isValid(value) },
      });
    };
}

/** An Indonesian mobile number in international form. Pair it with `@NormaliseWhatsapp()`. */
export const IsWhatsapp = createValidator(
  'INVALID_WHATSAPP',
  'whatsapp must be an Indonesian mobile number, for example 081234567890',
  (value) => typeof value === 'string' && isValidWhatsapp(value),
);

export const HasLetter = createValidator(
  'NEEDS_LETTER',
  'must contain at least one letter',
  (value) => typeof value === 'string' && /\p{L}/u.test(value),
);

export const HasDigit = createValidator(
  'NEEDS_DIGIT',
  'must contain at least one digit',
  (value) => typeof value === 'string' && /\d/.test(value),
);

/**
 * Applies `change` to string values only. Anything else passes through untouched so that the
 * type validators (`@IsString()`, `@IsEmail()`) reject it, instead of this crashing on a number.
 */
function mapStrings(change: (text: string) => string): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? change(value) : value,
  );
}

/**
 * Free text from a person (a name): control characters become spaces, runs of whitespace
 * collapse, and the ends are trimmed. It is still escaped on output; this only removes junk.
 */
export const CleanText = () =>
  mapStrings((text) =>
    text
      .replace(/\p{Cc}+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );

/** Emails are stored lower-case, so "Budi@Example.com" and "budi@example.com" are one account. */
export const NormaliseEmail = () =>
  mapStrings((text) => text.trim().toLowerCase());

export const NormaliseWhatsapp = () => mapStrings(normaliseWhatsapp);
