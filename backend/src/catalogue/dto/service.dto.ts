import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import {
  CleanMultilineText,
  CleanText,
  MayBeOmitted,
} from '../../common/validation/decorators';
import {
  FlagField,
  LabelField,
  SlugField,
  SortOrderField,
} from './catalogue-fields';

/**
 * Deliberately has no `id`, `createdAt` or anything else the server decides: with
 * `forbidNonWhitelisted`, a request that sends one is rejected.
 */
export class CreateServiceDto {
  @SlugField(60, 'photobooth-klasik')
  slug: string;

  @LabelField('Photobooth Klasik')
  name: string;

  @MayBeOmitted()
  @ApiProperty({ maxLength: 160, default: '' })
  @CleanText()
  @IsString()
  @MaxLength(160)
  tagline?: string;

  @MayBeOmitted()
  @ApiProperty({ maxLength: 4000, default: '' })
  @CleanMultilineText()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @MayBeOmitted()
  @SortOrderField()
  sortOrder?: number;

  @MayBeOmitted()
  @FlagField('An inactive service is hidden from visitors.')
  isActive?: boolean;
}

/** Every field optional: PATCH changes only what it sends. */
export class UpdateServiceDto {
  @MayBeOmitted()
  @SlugField(60, 'photobooth-klasik')
  slug?: string;

  @MayBeOmitted()
  @LabelField('Photobooth Klasik')
  name?: string;

  @MayBeOmitted()
  @ApiProperty({ maxLength: 160 })
  @CleanText()
  @IsString()
  @MaxLength(160)
  tagline?: string;

  @MayBeOmitted()
  @ApiProperty({ maxLength: 4000 })
  @CleanMultilineText()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @MayBeOmitted()
  @SortOrderField()
  sortOrder?: number;

  @MayBeOmitted()
  @FlagField('An inactive service is hidden from visitors.')
  isActive?: boolean;
}
