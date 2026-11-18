import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CleanText, IsDateText } from '../../common/validation/decorators';
import { PaymentStatus } from '../payment.entity';

/** The orders the queue can be sorted in: the oldest waiting first (a queue), or the newest. */
export const PAYMENT_SORTS = ['oldest', 'newest'] as const;
export type PaymentSort = (typeof PAYMENT_SORTS)[number];

/**
 * The query string of `GET /staff/payments`: the verification queue. Without a status it lists the
 * payments that are waiting for a decision, oldest first, which is the queue itself.
 */
export class StaffPaymentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: PaymentStatus,
    description: 'Without it, `pending`: what is waiting for a decision.',
  })
  @IsOptional()
  @IsEnum(PaymentStatus)
  status?: PaymentStatus;

  @ApiPropertyOptional({
    maxLength: 60,
    description:
      'Words to look for in the order code and the customer name. Every word must be found.',
  })
  @IsOptional()
  @CleanText()
  @IsString()
  @MaxLength(60)
  q?: string;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Payments made on or after this day.',
  })
  @IsOptional()
  @IsDateText()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Payments made on or before this day.',
  })
  @IsOptional()
  @IsDateText()
  to?: string;

  @ApiPropertyOptional({
    enum: PAYMENT_SORTS,
    description: 'Without it, the oldest first.',
  })
  @IsOptional()
  @IsIn(PAYMENT_SORTS)
  sort?: PaymentSort;
}
