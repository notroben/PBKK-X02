import helmet from 'helmet';

/**
 * Helmet's defaults (nosniff, frame protection, a strict Content-Security-Policy, ...), with one
 * change: `upgrade-insecure-requests` is switched off outside production. Over plain
 * http://localhost the browser would otherwise try to load Swagger UI's own scripts over
 * https and show a blank page.
 */
export function securityHeaders(isProduction: boolean) {
  return helmet({
    contentSecurityPolicy: {
      directives: { 'upgrade-insecure-requests': isProduction ? [] : null },
    },
  });
}
