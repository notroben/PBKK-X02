import type { Request } from 'express';
import type { User, UserRole } from '../users/user.entity';

/**
 * What an access token carries. The role in it is only a hint for the client: JwtAuthGuard
 * ignores it and reads the role from the database, so a demotion takes effect immediately.
 */
export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  iat: number;
  exp: number;
}

/** Who is calling, as the database says right now. Set on the request by JwtAuthGuard. */
export type AuthenticatedUser = Pick<
  User,
  'id' | 'email' | 'fullName' | 'whatsapp' | 'role'
>;

export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

/** Where a login came from. Kept with the refresh token so a suspicious session can be traced. */
export interface ClientContext {
  ip?: string;
  userAgent?: string;
}
