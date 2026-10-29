import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { MAX_PRICE } from '../../common/utils/money';
import { CleanText, IsSlug } from '../../common/validation/decorators';

/**
 * The rules for the fields that several request bodies share. Each rule is written once here, so
 * a create and an update can never disagree about, say, how long a name may be. Put
 * `@MayBeOmitted()` above one to make it optional (as in a PATCH).
 */

export const SlugField = (maxLength: number, example: string) =>
  applyDecorators(
    ApiProperty({
      example,
      maxLength,
      description: 'Lower-case letters and digits, joined by single hyphens.',
    }),
    IsSlug(),
    MaxLength(maxLength),
  );

/** A name shown to people: a service, a package or an add-on. */
export const LabelField = (example: string) =>
  applyDecorators(
    ApiProperty({ example, minLength: 2, maxLength: 80 }),
    CleanText(),
    IsString(),
    MinLength(2),
    MaxLength(80),
  );

export const PriceField = (example: number) =>
  applyDecorators(
    ApiProperty({
      example,
      minimum: 0,
      maximum: MAX_PRICE,
      description: 'Whole rupiah.',
    }),
    IsInt(),
    Min(0),
    Max(MAX_PRICE),
  );

export const SortOrderField = () =>
  applyDecorators(
    ApiProperty({
      example: 0,
      minimum: 0,
      maximum: 9999,
      description: 'Smaller numbers come first.',
    }),
    IsInt(),
    Min(0),
    Max(9999),
  );

export const FlagField = (description: string) =>
  applyDecorators(ApiProperty({ description }), IsBoolean());
