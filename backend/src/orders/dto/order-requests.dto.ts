import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PAYMENT_CHOICES, type PaymentChoice } from '../../pricing/quote';
import {
  CleanMultilineText,
  CleanText,
  IsDateText,
  IsSlug,
  IsTimeText,
  IsWhatsapp,
  MayBeOmitted,
  NormaliseWhatsapp,
} from '../../common/validation/decorators';

/** One add-on the customer wants, and how many. Never a price: the price is the catalogue's. */
export class AddonSelectionDto {
  @ApiProperty({ example: 'extra-hour' })
  @IsSlug()
  @MaxLength(40)
  code: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 100 })
  @IsInt()
  @Min(1)
  @Max(100)
  qty: number;
}

/**
 * What a customer picks, and nothing else (design §5.2). There is no price, total or status field:
 * a request that sends one is refused (`UNKNOWN_FIELD`) by the global `ValidationPipe`, so a price
 * can only ever come from the catalogue.
 */
export class OrderSelectionDto {
  @ApiProperty({ example: 'photobooth-event' })
  @IsSlug()
  @MaxLength(60)
  serviceSlug: string;

  @ApiProperty({ example: 'classic' })
  @IsSlug()
  @MaxLength(40)
  packageCode: string;

  @MayBeOmitted()
  @ApiPropertyOptional({ type: [AddonSelectionDto], maxItems: 10 })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AddonSelectionDto)
  addons: AddonSelectionDto[] = [];
}

/**
 * A quote: the selection, optionally with the date it is for. Without a date the price is still
 * given (the wizard shows it before the customer has chosen one) but whether a deposit is allowed
 * is not. The city and the date go together: each is required once the other is there.
 */
export class QuoteRequestDto extends OrderSelectionDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'From `GET /locations`. Needs `eventDate`.',
  })
  @ValidateIf(
    (quote: QuoteRequestDto) =>
      quote.locationId !== undefined || quote.eventDate !== undefined,
  )
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({
    example: '2026-12-12',
    description: 'Needs `locationId`.',
  })
  @ValidateIf(
    (quote: QuoteRequestDto) =>
      quote.locationId !== undefined || quote.eventDate !== undefined,
  )
  @IsDateText()
  eventDate?: string;

  @MayBeOmitted()
  @ApiPropertyOptional({ enum: PAYMENT_CHOICES, default: 'full' })
  @IsIn(PAYMENT_CHOICES)
  paymentChoice: PaymentChoice = 'full';
}

/** Placing an order: the selection, the city and date, how it will be paid, and who to contact. */
export class CreateOrderDto extends OrderSelectionDto {
  @ApiProperty({ format: 'uuid', description: 'From `GET /locations`.' })
  @IsUUID()
  locationId: string;

  @ApiProperty({ example: '2026-12-12' })
  @IsDateText()
  eventDate: string;

  @ApiProperty({ enum: PAYMENT_CHOICES })
  @IsIn(PAYMENT_CHOICES)
  paymentChoice: PaymentChoice;

  @ApiProperty({
    example: '19:00',
    description: 'Jakarta time, 24-hour clock.',
  })
  @IsTimeText()
  eventStartTime: string;

  @ApiProperty({
    example: 'Gedung Serbaguna, Jl. Contoh No. 5, Surabaya',
    maxLength: 300,
  })
  @CleanMultilineText()
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  eventAddress: string;

  @ApiProperty({
    example: 'Budi Santoso',
    description: 'Who the team contacts about this event.',
  })
  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  customerName: string;

  @ApiProperty({ example: '081234567890' })
  @NormaliseWhatsapp()
  @IsWhatsapp()
  customerWhatsapp: string;

  @MayBeOmitted()
  @ApiPropertyOptional({
    description: 'Who the invoice is made out to, if not the customer.',
  })
  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  billingName?: string;

  @MayBeOmitted()
  @ApiPropertyOptional({ maxLength: 300 })
  @CleanMultilineText()
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  billingAddress?: string;
}

/** Why an order is being cancelled. Optional for the customer. */
export class CancelOrderDto {
  @MayBeOmitted()
  @ApiPropertyOptional({ maxLength: 200 })
  @CleanText()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
