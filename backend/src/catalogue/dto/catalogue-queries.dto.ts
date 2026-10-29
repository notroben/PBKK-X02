import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { MAX_PRICE } from '../../common/utils/money';
import { CleanText } from '../../common/validation/decorators';

/** `-price` means highest first. `newest` is by when the package was created. */
export const PACKAGE_SORTS = ['price', '-price', 'newest', 'name'] as const;
export type PackageSort = (typeof PACKAGE_SORTS)[number];

/**
 * The query string of `GET /packages` (TECHNICAL_DESIGN.md §7.2). Query values are text, so the
 * numbers say `@Type(() => Number)`; a value that is not a number then fails `@IsInt()`.
 * `@IsOptional()` is safe here, unlike in a body: a query string cannot carry `null`.
 */
export class PackageSearchDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Words to look for in the package name, the service name and its tagline, ignoring case. Every word must be found.',
  })
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    example: 'photobooth-klasik',
    description: 'Only packages of the service with this slug.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  service?: string;

  @ApiPropertyOptional({ minimum: 0, description: 'Rupiah, inclusive.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE)
  priceMin?: number;

  @ApiPropertyOptional({ minimum: 0, description: 'Rupiah, inclusive.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_PRICE)
  priceMax?: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 24,
    description: 'Only packages of exactly this many hours.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  hours?: number;

  @ApiPropertyOptional({
    enum: PACKAGE_SORTS,
    description: 'Without it, the catalogue order the admin chose.',
  })
  @IsOptional()
  @IsIn(PACKAGE_SORTS)
  sort?: PackageSort;
}

/** The query string of the admin lists: a page and an optional search word. */
export class AdminSearchDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Looks in the name and the slug or code, ignoring case.',
  })
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(100)
  q?: string;
}
