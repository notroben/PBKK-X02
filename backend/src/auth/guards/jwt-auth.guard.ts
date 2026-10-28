import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import type { Request } from 'express';
import { UserStatus } from '../../users/user.entity';
import { UsersService } from '../../users/users.service';
import { unauthenticated } from '../auth.errors';
import type { AccessTokenClaims, AuthenticatedRequest } from '../auth.types';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

const BEARER = /^Bearer (\S+)$/i;

function bearerTokenFrom(request: Request): string | undefined {
  return BEARER.exec(request.headers.authorization ?? '')?.[1];
}

/**
 * Global (see AuthModule): every route requires a signed-in user unless it says `@Public()`.
 *
 * A valid signature is not enough. The guard also loads the user and requires `status = active`,
 * and takes the role from the database rather than from the token. So disabling or demoting
 * someone takes effect on their very next request, not when their 15-minute token runs out.
 * The price is one primary-key lookup per request.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = bearerTokenFrom(request);
    if (!token) throw unauthenticated();

    let claims: AccessTokenClaims;
    try {
      // Only HS256 is accepted, so a token cannot choose a weaker algorithm for itself.
      claims = await this.jwt.verifyAsync<AccessTokenClaims>(token, {
        algorithms: ['HS256'],
      });
    } catch {
      throw unauthenticated(); // bad signature, expired, malformed: all the same to the caller
    }
    if (!isUUID(claims.sub)) throw unauthenticated();

    const user = await this.users.findById(claims.sub);
    if (user?.status !== UserStatus.Active) throw unauthenticated();

    request.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      whatsapp: user.whatsapp,
      role: user.role,
    };
    return true;
  }
}
