import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Clock } from '../common/clock/clock';
import { AppException } from '../common/exceptions/app.exception';
import { durationToSeconds } from '../common/utils/duration';
import { type EnvironmentVariables } from '../config/env.validation';
import { type User, UserStatus } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { invalidCredentials, invalidRefreshToken } from './auth.errors';
import type { ClientContext } from './auth.types';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { PasswordService } from './password.service';
import {
  type IssuedRefreshToken,
  RefreshTokenService,
} from './refresh-token.service';

/** What a successful login or refresh produces. The controller turns it into a body and a cookie. */
export interface AuthSession {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: User;
}

@Injectable()
export class AuthService {
  private readonly accessTtlSeconds: number;

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly jwt: JwtService,
    private readonly clock: Clock,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.accessTtlSeconds = durationToSeconds(
      config.get('JWT_ACCESS_TTL', { infer: true }),
    );
  }

  async register(input: RegisterDto): Promise<User> {
    return this.users.createCustomer({
      email: input.email,
      passwordHash: await this.passwords.hash(input.password),
      fullName: input.fullName,
      whatsapp: input.whatsapp,
    });
  }

  async login(input: LoginDto, context: ClientContext): Promise<AuthSession> {
    const user = await this.users.findByEmailForLogin(input.email);
    if (!user) {
      await this.passwords.spendTime(input.password);
      throw invalidCredentials();
    }
    if (!(await this.passwords.verify(user.passwordHash, input.password))) {
      throw invalidCredentials();
    }
    // Only someone who knows the password learns the account is disabled.
    if (user.status !== UserStatus.Active) {
      throw new AppException(
        'ACCOUNT_DISABLED',
        'This account has been disabled',
        HttpStatus.FORBIDDEN,
      );
    }

    await this.users.recordLogin(user.id, this.clock.now());
    return this.openSession(
      user,
      await this.refreshTokens.issue(user.id, context),
    );
  }

  async refresh(
    refreshToken: string | undefined,
    context: ClientContext,
  ): Promise<AuthSession> {
    if (!refreshToken) throw invalidRefreshToken();

    const result = await this.refreshTokens.rotate(refreshToken, context);
    // Unknown, expired, revoked and reused tokens all get the same answer.
    if (result.outcome !== 'rotated') throw invalidRefreshToken();
    return this.openSession(result.user, result);
  }

  /** Always succeeds: logging out with a missing or stale cookie has nothing left to undo. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) await this.refreshTokens.endSession(refreshToken);
  }

  private async openSession(
    user: User,
    refresh: IssuedRefreshToken,
  ): Promise<AuthSession> {
    return {
      accessToken: await this.jwt.signAsync({ sub: user.id, role: user.role }),
      expiresIn: this.accessTtlSeconds,
      refreshToken: refresh.token,
      refreshExpiresAt: refresh.expiresAt,
      user,
    };
  }
}
