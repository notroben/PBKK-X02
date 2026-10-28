import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Opts a route, or a whole controller, out of authentication. Authentication is the default:
 * JwtAuthGuard is global, so a route someone forgot to think about is closed, not open.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
