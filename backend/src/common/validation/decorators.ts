import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  registerDecorator,
  ValidateIf,
  type ValidationOptions,
} from 'class-validator';
import { isValidWhatsapp, normaliseWhatsapp } from '../utils/phone';
import { isRealDate } from '../utils/wib-time';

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
 * Marks a body field that may be left out (a field of a PATCH, or a create field with a default).
 * It is used instead of class-validator's `@IsOptional()`, which also waves `null` through: a
 * `{ "name": null }` would then reach the database and fail there as a 500. Here only a missing
 * field is skipped; a field that is present must pass its checks, so `null` is a 400.
 */
export const MayBeOmitted = () =>
  applyDecorators(
    ValidateIf((_object, value) => value !== undefined),
    ApiPropertyOptional(),
  );

/**
 * A name that is safe inside a URL: lower-case letters and digits, with single hyphens between
 * them (`photobooth-event`). Used for service slugs and for package and add-on codes, which
 * appear in addresses and are what an order refers to.
 */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const IsSlug = createValidator(
  'INVALID_SLUG',
  'must be lower-case letters and digits, joined by single hyphens',
  (value) => typeof value === 'string' && SLUG_PATTERN.test(value),
);

/**
 * A calendar month written the way the API and the address bar write it: `2026-11`. Years 2000 to
 * 2099 only; this application has no use for others, and the limit keeps every date it works out
 * in the plain four-digit form.
 */
export const MONTH_PATTERN = /^20\d{2}-(?:0[1-9]|1[0-2])$/;

export const IsMonth = createValidator(
  'INVALID_MONTH',
  'must be a month written like 2026-11',
  (value) => typeof value === 'string' && MONTH_PATTERN.test(value),
);

/** A real calendar day written the way the API writes it: `2026-11-04` (not `2026-02-30`). */
export const IsDateText = createValidator(
  'INVALID_DATE',
  'must be a real date written like 2026-11-04',
  (value) => typeof value === 'string' && isRealDate(value),
);

/** A time of day on a 24-hour clock, `09:30`: two digits, a colon, two digits. */
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const IsTimeText = createValidator(
  'INVALID_TIME',
  'must be a time of day written like 09:30',
  (value) => typeof value === 'string' && TIME_PATTERN.test(value),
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

/**
 * Free text that may run over several lines (a description). Control characters other than the
 * line break become spaces, Windows line endings become plain ones, spaces at the end of a line
 * go, three or more line breaks in a row become two, and the ends are trimmed. Like CleanText it
 * only removes junk; the text is still escaped wherever it is shown.
 */
export const CleanMultilineText = () =>
  mapStrings((text) =>
    text
      .replace(/\r\n?/g, '\n')
      .replace(/(?!\n)\p{Cc}/gu, ' ')
      .replace(/ +\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  );

/**
 * A whole number that arrived as text: the fields of a multipart form are always text, so an
 * amount comes as `"500000"`. Only plain digits are converted. `"1e3"`, `"1.5"`, `"-5"`, `" "` and
 * `"0x10"` are left as text, so `@IsInt()` refuses them: `Number()` alone would turn the first and
 * the last into numbers, and an empty field into 0. A real number (from a JSON body) passes through.
 */
export const WholeNumberFromText = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d{1,15}$/.test(value.trim())
      ? Number(value.trim())
      : value,
  );

/** Emails are stored lower-case, so "Budi@Example.com" and "budi@example.com" are one account. */
export const NormaliseEmail = () =>
  mapStrings((text) => text.trim().toLowerCase());

export const NormaliseWhatsapp = () => mapStrings(normaliseWhatsapp);
