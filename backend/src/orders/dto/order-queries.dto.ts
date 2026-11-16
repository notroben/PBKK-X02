import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CleanText, IsDateText } from '../../common/validation/decorators';
import { OrderStatus } from '../order.entity';

/**
 * The query string of `GET /orders` (a customer's own orders). Query values are text, so a number
 * or a date is checked as text. `@IsOptional()` is safe here, unlike in a body: a query string
 * cannot carry `null`.
 */
export class MyOrdersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Only events on or after this date.',
  })
  @IsOptional()
  @IsDateText()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Only events on or before this date.',
  })
  @IsOptional()
  @IsDateText()
  to?: string;

  @ApiPropertyOptional({
    maxLength: 30,
    description:
      'Part of the order code, ignoring case: `0142` finds FM-2026-0142.',
  })
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(30)
  q?: string;
}

/** The orders staff can sort by. `-event` is the latest event first. */
export const STAFF_ORDER_SORTS = [
  'newest',
  'oldest',
  'event',
  '-event',
] as const;
export type StaffOrderSort = (typeof STAFF_ORDER_SORTS)[number];

/** Query strings spell booleans "true" and "false"; anything else is left to `@IsBoolean()` to refuse. */
function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

/** The query string of `GET /staff/orders`: every order, with the filters staff need (design §7.2). */
export class StaffOrdersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    maxLength: 60,
    description:
      'Words to look for in the order code, the customer name and the WhatsApp number. Every word must be found.',
  })
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(60)
  q?: string;

  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only this city.' })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Events on or after.',
  })
  @IsOptional()
  @IsDateText()
  eventFrom?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Events on or before.',
  })
  @IsOptional()
  @IsDateText()
  eventTo?: string;

  @ApiPropertyOptional({
    description:
      '`true`: only orders still waiting for money (awaiting payment or partly paid). `false`: only the others.',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  unpaid?: boolean;

  @ApiPropertyOptional({
    enum: STAFF_ORDER_SORTS,
    description: 'Without it, the newest order first.',
  })
  @IsOptional()
  @IsIn(STAFF_ORDER_SORTS)
  sort?: StaffOrderSort;
}
