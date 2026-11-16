import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Max, Min } from 'class-validator';
import { MayBeOmitted } from '../../common/validation/decorators';
import {
  FlagField,
  LabelField,
  PriceField,
  SlugField,
  SortOrderField,
} from './catalogue-fields';

const DURATION = {
  example: 3,
  minimum: 1,
  maximum: 24,
  description: 'Hours of service on the day.',
};

export class CreatePackageDto {
  @ApiProperty({ format: 'uuid', description: 'The service it belongs to.' })
  @IsUUID()
  serviceId: string;

  @SlugField(40, 'classic')
  code: string;

  @LabelField('Photobooth Classic')
  label: string;

  @ApiProperty(DURATION)
  @IsInt()
  @Min(1)
  @Max(24)
  durationHours: number;

  @PriceField(1_500_000)
  price: number;

  @MayBeOmitted()
  @FlagField(
    'Offered add-ons marked "top tier only" need a package with this on.',
  )
  isTopTier?: boolean;

  @MayBeOmitted()
  @FlagField('An inactive package is hidden from visitors.')
  isActive?: boolean;

  @MayBeOmitted()
  @SortOrderField()
  sortOrder?: number;
}

/** A package never moves to another service, so there is no `serviceId` here: sending one is a 400. */
export class UpdatePackageDto {
  @MayBeOmitted()
  @SlugField(40, 'classic')
  code?: string;

  @MayBeOmitted()
  @LabelField('Photobooth Classic')
  label?: string;

  @MayBeOmitted()
  @ApiProperty(DURATION)
  @IsInt()
  @Min(1)
  @Max(24)
  durationHours?: number;

  @MayBeOmitted()
  @PriceField(1_500_000)
  price?: number;

  @MayBeOmitted()
  @FlagField(
    'Offered add-ons marked "top tier only" need a package with this on.',
  )
  isTopTier?: boolean;

  @MayBeOmitted()
  @FlagField('An inactive package is hidden from visitors.')
  isActive?: boolean;

  @MayBeOmitted()
  @SortOrderField()
  sortOrder?: number;
}
