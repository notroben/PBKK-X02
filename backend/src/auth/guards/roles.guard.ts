import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '../../users/user.entity';
import { forbidden } from '../auth.errors';
import type { AuthenticatedRequest } from '../auth.types';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Global, and registered after JwtAuthGuard, so `request.user` is already set (and already
 * checked against the database) by the time this runs. A route with no `@Roles` is open to any
 * signed-in user; a route with one is open only to the listed roles.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!allowed || allowed.length === 0) return true;

    // `user` is missing only when @Roles was put on a @Public route: refuse rather than crash.
    const { user } = context
      .switchToHttp()
      .getRequest<Partial<AuthenticatedRequest>>();
    if (!user || !allowed.includes(user.role)) throw forbidden();
    return true;
  }
}
