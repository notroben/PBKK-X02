import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.ts'
import { ApiStatus } from '../components/ApiStatus.tsx'
import { Logo } from '../components/Logo.tsx'
import { id } from '../i18n/id.ts'

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-sm font-medium ${
    isActive ? 'bg-accent-soft text-accent' : 'text-stone-600 hover:bg-stone-100'
  }`

/** The frame around every page: header with navigation, the page itself, and a footer. */
export function RootLayout() {
  const { status, user, logout } = useAuth()
  const isStaff = user?.role === 'operator' || user?.role === 'admin'
  const isCustomer = user?.role === 'customer'
  const isAdmin = user?.role === 'admin'

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link to="/" aria-label={id.brand}>
            <Logo />
          </Link>
          <nav className="flex flex-wrap items-center gap-1">
            <NavLink to="/" end className={navLinkClass}>
              {id.nav.home}
            </NavLink>
            <NavLink to="/katalog" className={navLinkClass}>
              {id.nav.catalogue}
            </NavLink>
            <NavLink to="/ketersediaan" className={navLinkClass}>
              {id.nav.availability}
            </NavLink>
            {isCustomer && (
              <>
                <NavLink to="/pesan" className={navLinkClass}>
                  {id.nav.book}
                </NavLink>
                <NavLink to="/pesanan" end className={navLinkClass}>
                  {id.nav.orders}
                </NavLink>
              </>
            )}
            {isStaff && (
              <>
                <NavLink to="/staf" end className={navLinkClass}>
                  {id.nav.staff}
                </NavLink>
                <NavLink to="/staf/pembayaran" className={navLinkClass}>
                  {id.nav.verification}
                </NavLink>
              </>
            )}
            {isAdmin && (
              <NavLink to="/admin/katalog" className={navLinkClass}>
                {id.nav.admin}
              </NavLink>
            )}
            {status === 'anonymous' && (
              <>
                <NavLink to="/masuk" className={navLinkClass}>
                  {id.nav.login}
                </NavLink>
                <NavLink to="/daftar" className={navLinkClass}>
                  {id.nav.register}
                </NavLink>
              </>
            )}
            {user && (
              <>
                <span className="hidden px-3 text-sm text-stone-500 sm:inline">{user.fullName}</span>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="rounded-md px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100"
                >
                  {id.nav.logout}
                </button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 print:max-w-none print:p-0">
        <Outlet />
      </main>

      <footer className="border-t border-stone-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 text-xs text-stone-500">
          <span>{id.footer.copyright}</span>
          <ApiStatus />
        </div>
      </footer>
    </div>
  )
}
