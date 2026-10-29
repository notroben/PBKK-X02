import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CleanText, MayBeOmitted } from '../../common/validation/decorators';
import {
  FlagField,
  LabelField,
  PriceField,
  SlugField,
} from './catalogue-fields';

export const MAX_ADDON_QTY = 1000;

const UNIT = { example: 'jam', minLength: 1, maxLength: 30 };

const MAX_QTY = {
  type: Number,
  nullable: true,
  minimum: 1,
  maximum: MAX_ADDON_QTY,
  description: 'The most units one order may take. `null` means no fixed cap.',
};

export class CreateAddonDto {
  @SlugField(40, 'extra-hour')
  code: string;

  @LabelField('Tambah durasi')
  label: string;

  @PriceField(350_000)
  price: number;

  @ApiProperty(UNIT)
  @CleanText()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  unit: string;

  // `null` is a real answer here ("no cap"), so unlike the other optional fields it is allowed.
  @ApiPropertyOptional(MAX_QTY)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ADDON_QTY)
  maxQty?: number | null;

  @MayBeOmitted()
  @FlagField("When on, the units cannot exceed the package's hours.")
  capByDuration?: boolean;

  @MayBeOmitted()
  @FlagField('An inactive add-on is hidden from visitors.')
  isActive?: boolean;
}

export class UpdateAddonDto {
  @MayBeOmitted()
  @SlugField(40, 'extra-hour')
  code?: string;

  @MayBeOmitted()
  @LabelField('Tambah durasi')
  label?: string;

  @MayBeOmitted()
  @PriceField(350_000)
  price?: number;

  @MayBeOmitted()
  @ApiProperty(UNIT)
  @CleanText()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  unit?: string;

  @ApiPropertyOptional(MAX_QTY)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_ADDON_QTY)
  maxQty?: number | null;

  @MayBeOmitted()
  @FlagField("When on, the units cannot exceed the package's hours.")
  capByDuration?: boolean;

  @MayBeOmitted()
  @FlagField('An inactive add-on is hidden from visitors.')
  isActive?: boolean;
}
