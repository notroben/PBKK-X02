import { createBrowserRouter } from 'react-router-dom'
import { GuestOnly, RequireAuth, RequireRole } from './auth/guards.tsx'
import { RootLayout } from './layouts/RootLayout.tsx'
import { AvailabilityPage } from './pages/AvailabilityPage.tsx'
import { CatalogPage } from './pages/CatalogPage.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { RegisterPage } from './pages/RegisterPage.tsx'
import { ServicePage } from './pages/ServicePage.tsx'
import { StaffHomePage } from './pages/StaffHomePage.tsx'
import { AdminCataloguePage } from './pages/admin/AdminCataloguePage.tsx'
import { AdminServicePage } from './pages/admin/AdminServicePage.tsx'

/**
 * Every page renders inside RootLayout's <Outlet />. Route paths are in Indonesian because users
 * see them in the address bar. The guard routes (no path of their own) wrap the pages inside
 * them: they decide what the screen shows, while the API enforces the same rules on every call.
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'katalog', element: <CatalogPage /> },
      { path: 'layanan/:slug', element: <ServicePage /> },
      { path: 'ketersediaan', element: <AvailabilityPage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: 'masuk', element: <LoginPage /> },
          { path: 'daftar', element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <RequireRole roles={['operator', 'admin']} />,
            children: [{ path: 'staf', element: <StaffHomePage /> }],
          },
          {
            element: <RequireRole roles={['admin']} />,
            children: [
              { path: 'admin/katalog', element: <AdminCataloguePage /> },
              { path: 'admin/katalog/layanan/:serviceId', element: <AdminServicePage /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
