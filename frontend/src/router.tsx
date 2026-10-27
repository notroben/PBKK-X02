import { createBrowserRouter } from 'react-router-dom'
import { RootLayout } from './layouts/RootLayout.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { RegisterPage } from './pages/RegisterPage.tsx'

/**
 * Every page renders inside RootLayout's <Outlet />. Route paths are in Indonesian because
 * users see them in the address bar. Role-based route guards arrive with authentication (Phase 1).
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'masuk', element: <LoginPage /> },
      { path: 'daftar', element: <RegisterPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
