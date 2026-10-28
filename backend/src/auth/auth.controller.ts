import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { AuthenticatedUser, ClientContext } from './auth.types';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { AuthResponseDto, UserProfileDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshCookie } from './refresh-cookie';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Login attempts are counted per address *and* email. Counting by address alone would let one
 * person's typos lock out everyone behind the same office router, and counting by email alone
 * would let a stranger lock an account out by guessing at it from anywhere.
 */
function ipAndEmail(request: Record<string, unknown>): string {
  const body = request.body as { email?: unknown } | undefined;
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  return `${String(request.ip)}|${email}`;
}

function clientContext(request: Request): ClientContext {
  return { ip: request.ip, userAgent: request.get('user-agent') };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly refreshCookie: RefreshCookie,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: HOUR } })
  @Post('register')
  @ApiOperation({ summary: 'Create a customer account' })
  @ApiCreatedResponse({ type: UserProfileDto })
  @ApiConflictResponse({
    description: 'EMAIL_TAKEN: the email already has an account.',
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 10 registrations an hour from one address.',
  })
  async register(@Body() dto: RegisterDto): Promise<UserProfileDto> {
    return UserProfileDto.from(await this.auth.register(dto));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: MINUTE, getTracker: ipAndEmail } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({
    summary: 'Log in',
    description:
      'Returns an access token in the body and sets the refresh token as an httpOnly cookie.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({
    description: 'INVALID_CREDENTIALS: wrong email or password.',
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 5 attempts a minute for one address and email.',
  })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const session = await this.auth.login(dto, clientContext(request));
    this.refreshCookie.set(
      response,
      session.refreshToken,
      session.refreshExpiresAt,
    );
    return AuthResponseDto.from(session);
  }

  /** Public because it is authenticated by the cookie, not by an access token (which has usually expired by now). */
  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  @ApiOperation({
    summary: 'Exchange the refresh cookie for a new access token',
    description:
      'Rotates the refresh token: the cookie is replaced, and presenting an old one again revokes the whole session.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({ description: 'INVALID_REFRESH_TOKEN' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    try {
      const session = await this.auth.refresh(
        this.refreshCookie.read(request),
        clientContext(request),
      );
      this.refreshCookie.set(
        response,
        session.refreshToken,
        session.refreshExpiresAt,
      );
      return AuthResponseDto.from(session);
    } catch (error) {
      // A dead cookie is useless; stop the browser from sending it again.
      this.refreshCookie.clear(response);
      throw error;
    }
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  @ApiOperation({
    summary: 'Log out: revoke the refresh token and clear the cookie',
  })
  @ApiNoContentResponse()
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(this.refreshCookie.read(request));
    this.refreshCookie.clear(response);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'The signed-in account' })
  @ApiOkResponse({ type: UserProfileDto })
  me(@CurrentUser() user: AuthenticatedUser): UserProfileDto {
    return UserProfileDto.from(user);
  }
}
