import { Link, NavLink, Outlet } from 'react-router-dom'
import { ApiStatus } from '../components/ApiStatus.tsx'
import { Logo } from '../components/Logo.tsx'
import { id } from '../i18n/id.ts'

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-sm font-medium ${
    isActive
      ? 'bg-amber-100 text-amber-900'
      : 'text-stone-600 hover:bg-stone-100'
  }`

/** The frame around every page: header with navigation, the page itself, and a footer. */
export function RootLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" aria-label={id.brand}>
            <Logo />
          </Link>
          <nav className="flex gap-1">
            <NavLink to="/" end className={navLinkClass}>
              {id.nav.home}
            </NavLink>
            <NavLink to="/masuk" className={navLinkClass}>
              {id.nav.login}
            </NavLink>
            <NavLink to="/daftar" className={navLinkClass}>
              {id.nav.register}
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <Outlet />
      </main>

      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 text-xs text-stone-500">
          <span>{id.footer.copyright}</span>
          <ApiStatus />
        </div>
      </footer>
    </div>
  )
}
