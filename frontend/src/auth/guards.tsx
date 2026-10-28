import { Navigate, Outlet, useLocation } from 'react-router-dom'
import type { Role } from '../api/types.ts'
import { ForbiddenPage } from '../pages/ForbiddenPage.tsx'
import { id } from '../i18n/id.ts'
import { useAuth } from './useAuth.ts'

/**
 * These guards decide what the screen shows; they do not protect anything. The browser is the
 * user's to modify, so the API checks the token and the role on every call (TECHNICAL_DESIGN.md
 * §6). A guard here only spares an honest user from a page that would fail.
 */

function Loading() {
  return <p className="text-stone-500">{id.common.loading}</p>
}

/** Where to go after signing in: back to the page that asked for it, if it was an address on this site. */
function destinationAfterLogin(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}

/** Pages for signed-in people. Everyone else is sent to the login page, which sends them back afterwards. */
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <Loading />
  if (status === 'anonymous') {
    return <Navigate to="/masuk" replace state={{ from: `${location.pathname}${location.search}` }} />
  }
  return <Outlet />
}

/** Pages for some roles only. Put it inside `RequireAuth`. */
export function RequireRole({ roles }: { roles: Role[] }) {
  const { status, user } = useAuth()

  if (status === 'loading') return <Loading />
  if (!user || !roles.includes(user.role)) return <ForbiddenPage />
  return <Outlet />
}

/** The login and register pages: pointless once signed in, so signed-in people are moved along. */
export function GuestOnly() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <Loading />
  if (status === 'authenticated') {
    return <Navigate to={destinationAfterLogin(location.state)} replace />
  }
  return <Outlet />
}
