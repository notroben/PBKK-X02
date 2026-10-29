import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;
/**
 * Far beyond any real list. It exists so that `?page=1000000000000` is a clean 400 and not an
 * OFFSET too large for the database, which would be a 500.
 */
export const MAX_PAGE = 10_000;

/**
 * The `page` and `limit` every list endpoint accepts (TECHNICAL_DESIGN.md §7.1). Query-string values
 * arrive as text, so `@Type(() => Number)` converts them before the checks run. A request that
 * leaves them out gets the defaults below.
 */
export class PaginationQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_LIMIT,
    default: DEFAULT_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit: number = DEFAULT_LIMIT;
}
