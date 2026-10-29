import { ApiProperty } from '@nestjs/swagger';

/** Where a page sits in the whole list. */
export class PageMeta {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 42, description: 'How many items match in all.' })
  total: number;

  @ApiProperty({ example: 3, description: '0 when nothing matches.' })
  totalPages: number;
}

/** The envelope every list endpoint answers with (TECHNICAL_DESIGN.md §7.1). */
export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

/** How many rows to skip to reach the start of `page` (counting from 1). */
export function offsetOf({
  page,
  limit,
}: {
  page: number;
  limit: number;
}): number {
  return (page - 1) * limit;
}

export function paginated<T>(
  data: T[],
  total: number,
  { page, limit }: { page: number; limit: number },
): Paginated<T> {
  return {
    data,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}
