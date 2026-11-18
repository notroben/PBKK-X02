import { createBrowserRouter } from 'react-router-dom'
import { GuestOnly, RequireAuth, RequireRole } from './auth/guards.tsx'
import { RootLayout } from './layouts/RootLayout.tsx'
import { AvailabilityPage } from './pages/AvailabilityPage.tsx'
import { BookingPage } from './pages/BookingPage.tsx'
import { CatalogPage } from './pages/CatalogPage.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { InvoicePage } from './pages/InvoicePage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { MyOrdersPage } from './pages/MyOrdersPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { OrderPage } from './pages/OrderPage.tsx'
import { RegisterPage } from './pages/RegisterPage.tsx'
import { ServicePage } from './pages/ServicePage.tsx'
import { StaffOrdersPage } from './pages/StaffOrdersPage.tsx'
import { StaffPaymentsPage } from './pages/StaffPaymentsPage.tsx'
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
            element: <RequireRole roles={['customer']} />,
            children: [
              { path: 'pesan', element: <BookingPage /> },
              { path: 'pesanan', element: <MyOrdersPage /> },
            ],
          },
          // Customers and staff both open an order or an invoice; the API decides whose is whose.
          { path: 'pesanan/:orderId', element: <OrderPage /> },
          { path: 'faktur/:invoiceId', element: <InvoicePage /> },
          {
            element: <RequireRole roles={['operator', 'admin']} />,
            children: [
              { path: 'staf', element: <StaffOrdersPage /> },
              { path: 'staf/pembayaran', element: <StaffPaymentsPage /> },
              { path: 'staf/pesanan/:orderId', element: <OrderPage /> },
            ],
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
