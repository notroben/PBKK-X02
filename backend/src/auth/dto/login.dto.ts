import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { NormaliseEmail } from '../../common/validation/decorators';

/**
 * No password-strength rules here: those apply when a password is *chosen*. Checking them at
 * login would only tell an attacker the policy, and would lock out anyone whose password
 * predates a policy change.
 */
export class LoginDto {
  @ApiProperty({ example: 'budi@example.com' })
  @NormaliseEmail()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'tompel-2026-ok' })
  @IsString()
  @MinLength(1)
  @MaxLength(128) // the length cap on a new password, so a huge value cannot be used to burn CPU
  password: string;
}
