import { forbidden } from '../auth/auth.errors';
import type { AuthenticatedUser } from '../auth/auth.types';
import { UserRole } from '../users/user.entity';
import type { Order } from './order.entity';

/**
 * Who may look at an order, and at what belongs to it (its invoices, later its payments). A role
 * check on the route is not enough: it says "customers may open an order", not "this customer may
 * open this one". Staff see every order; a customer sees only their own, and is told `403` for
 * anyone else's (design §6.3, O17). Services call it, so a route cannot forget.
 */
export function assertCanSee(
  user: Pick<AuthenticatedUser, 'id' | 'role'>,
  order: Pick<Order, 'userId'>,
): void {
  if (user.role === UserRole.Customer && order.userId !== user.id) {
    throw forbidden();
  }
}
