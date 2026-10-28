import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import {
  CleanText,
  HasDigit,
  HasLetter,
  IsWhatsapp,
  NormaliseEmail,
  NormaliseWhatsapp,
} from '../../common/validation/decorators';

/**
 * Deliberately has no `role` or `status`: with `forbidNonWhitelisted` a request that sends one is
 * rejected, and the service creates a customer no matter what. Nobody becomes staff by registering.
 */
export class RegisterDto {
  @ApiProperty({ example: 'budi@example.com', maxLength: 254 })
  @NormaliseEmail()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({
    minLength: 10,
    maxLength: 128,
    example: 'tompel-2026-ok',
    description:
      'At least 10 characters, with at least one letter and one digit.',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @HasLetter()
  @HasDigit()
  password: string;

  @ApiProperty({ example: 'Budi Santoso', minLength: 2, maxLength: 100 })
  @CleanText()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName: string;

  @ApiProperty({
    example: '0812-3456-7890',
    description:
      'An Indonesian mobile number. Spaces, dashes, a leading 0 or +62 are all accepted and normalised to 6281234567890.',
  })
  @NormaliseWhatsapp()
  @IsWhatsapp()
  whatsapp: string;
}
