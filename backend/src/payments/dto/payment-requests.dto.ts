import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { MAX_PRICE } from '../../common/utils/money';
import {
  CleanText,
  IsDateText,
  MayBeOmitted,
  WholeNumberFromText,
} from '../../common/validation/decorators';
import { PaymentMethod } from '../payment.entity';

/**
 * What a customer says about a payment they made: how much, and on what day. The proof itself is
 * the file in the `proof` part of the same multipart request. There is no status, method or order
 * field to send: a request that names one is refused (`UNKNOWN_FIELD`), and the order comes from
 * the address.
 */
export class SubmitProofDto {
  @ApiProperty({
    example: 500_000,
    description: 'Whole rupiah. Sent as text in a form, which is fine.',
  })
  @WholeNumberFromText()
  @IsInt()
  @Min(1)
  @Max(MAX_PRICE)
  amount: number;

  @ApiProperty({
    example: '2026-12-03',
    description: 'The day you made the transfer.',
  })
  @IsDateText()
  paidOn: string;
}

/** Staff recording a payment they received themselves (cash, or a transfer seen on the statement). */
export class RecordPaymentDto extends SubmitProofDto {
  @MayBeOmitted()
  @ApiPropertyOptional({
    enum: PaymentMethod,
    description: 'Without it, a bank transfer.',
  })
  @IsEnum(PaymentMethod)
  method: PaymentMethod = PaymentMethod.BankTransfer;
}

export class VoidPaymentDto {
  @ApiProperty({
    maxLength: 300,
    example: 'Uang ini sebenarnya untuk pesanan lain.',
    description:
      'Why the payment is taken back. For the team: the customer is not shown it.',
  })
  @CleanText()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}

export class RejectPaymentDto {
  @ApiProperty({
    maxLength: 300,
    example: 'Jumlah di bukti tidak sama dengan yang kamu isi.',
    description: 'Why the proof was not accepted. The customer reads this.',
  })
  @CleanText()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}
