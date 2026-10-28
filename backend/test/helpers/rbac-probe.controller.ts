import { Controller, Get } from '@nestjs/common';
import { Public } from '../../src/auth/decorators/public.decorator';
import { Roles } from '../../src/auth/decorators/roles.decorator';
import { UserRole } from '../../src/users/user.entity';

/**
 * One route for each access rule, so the guards can be tested before the real staff and admin
 * routes exist (Phase 2 onwards). They sit under /staff and /admin on purpose: the sweep in
 * access-control.e2e-spec.ts applies the "everything under /admin and /staff is closed to
 * customers" rule by path, and these show it working. Registered by tests only.
 */
@Controller()
export class RbacProbeController {
  @Public()
  @Get('probe/public')
  open(): { ok: true } {
    return { ok: true };
  }

  @Get('probe/any')
  anyone(): { ok: true } {
    return { ok: true };
  }

  @Roles(UserRole.Operator, UserRole.Admin)
  @Get('staff/probe')
  staff(): { ok: true } {
    return { ok: true };
  }

  @Roles(UserRole.Admin)
  @Get('admin/probe')
  admin(): { ok: true } {
    return { ok: true };
  }
}
