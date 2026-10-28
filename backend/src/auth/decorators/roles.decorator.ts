import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../users/user.entity';

export const ROLES_KEY = 'roles';

/**
 * Limits a route, or a whole controller, to the listed roles: `@Roles(UserRole.Operator,
 * UserRole.Admin)`. A route without it is open to any signed-in user; whether that user owns the
 * thing they ask for is a separate check inside the service (TECHNICAL_DESIGN.md §6.3).
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
