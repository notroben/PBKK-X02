import { ApiProperty } from '@nestjs/swagger';
import { type User, UserRole } from '../../users/user.entity';
import type { AuthSession } from '../auth.service';

/** The account as the client may see it. Built field by field, so a new column is private until someone chooses to expose it. */
export class UserProfileDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'budi@example.com' })
  email: string;

  @ApiProperty({ example: 'Budi Santoso' })
  fullName: string;

  @ApiProperty({ type: String, nullable: true, example: '6281234567890' })
  whatsapp: string | null;

  @ApiProperty({ enum: UserRole })
  role: UserRole;

  static from(
    user: Pick<User, 'id' | 'email' | 'fullName' | 'whatsapp' | 'role'>,
  ): UserProfileDto {
    const profile = new UserProfileDto();
    profile.id = user.id;
    profile.email = user.email;
    profile.fullName = user.fullName;
    profile.whatsapp = user.whatsapp;
    profile.role = user.role;
    return profile;
  }
}

/** Returned by login and refresh. The refresh token is not in it: it travels only in the httpOnly cookie. */
export class AuthResponseDto {
  @ApiProperty({
    description:
      'A short-lived JWT. Keep it in memory and send it as `Authorization: Bearer`.',
  })
  accessToken: string;

  @ApiProperty({
    example: 900,
    description: 'Seconds until the access token expires.',
  })
  expiresIn: number;

  @ApiProperty({ type: UserProfileDto })
  user: UserProfileDto;

  static from(session: AuthSession): AuthResponseDto {
    const response = new AuthResponseDto();
    response.accessToken = session.accessToken;
    response.expiresIn = session.expiresIn;
    response.user = UserProfileDto.from(session.user);
    return response;
  }
}
