import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppException } from '../../common/exceptions/app.exception';
import { UserRole } from '../../users/user.entity';
import { Roles } from '../decorators/roles.decorator';
import { RolesGuard } from './roles.guard';

@Roles(UserRole.Admin)
class AdminController {
  inherits(): void {}

  @Roles(UserRole.Operator, UserRole.Admin)
  widened(): void {}
}

class OpenController {
  anyone(): void {}

  @Roles(UserRole.Operator)
  staffOnly(): void {}
}

/** A stand-in for Nest's ExecutionContext: the class and method being called, and a request. */
function contextFor(
  controller: { prototype: object },
  handler: string,
  user?: { role: UserRole },
): ExecutionContext {
  const methods = controller.prototype as Record<string, () => void>;
  return {
    getClass: () => controller,
    getHandler: () => methods[handler],
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('lets any signed-in user through a route with no @Roles', () => {
    const context = contextFor(OpenController, 'anyone', {
      role: UserRole.Customer,
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('lets a listed role through', () => {
    const context = contextFor(OpenController, 'staffOnly', {
      role: UserRole.Operator,
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('refuses an unlisted role with 403 FORBIDDEN', () => {
    const context = contextFor(OpenController, 'staffOnly', {
      role: UserRole.Customer,
    });

    expect(() => guard.canActivate(context)).toThrow(AppException);
    try {
      guard.canActivate(context);
    } catch (error) {
      expect(error).toMatchObject({ code: 'FORBIDDEN' });
      expect((error as AppException).getStatus()).toBe(403);
    }
  });

  it('applies a controller-level @Roles to every route in it', () => {
    expect(
      guard.canActivate(
        contextFor(AdminController, 'inherits', { role: UserRole.Admin }),
      ),
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        contextFor(AdminController, 'inherits', { role: UserRole.Operator }),
      ),
    ).toThrow(AppException);
  });

  it('lets a route’s own @Roles replace the controller’s, not add to it', () => {
    const context = contextFor(AdminController, 'widened', {
      role: UserRole.Operator,
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('refuses instead of crashing when there is no user, as on a @Public route that also has @Roles', () => {
    const context = contextFor(OpenController, 'staffOnly', undefined);

    expect(() => guard.canActivate(context)).toThrow(AppException);
  });
});
