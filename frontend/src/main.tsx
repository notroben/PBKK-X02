import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { restoreSession } from './api/auth.ts'
import './index.css'
import { router } from './router.tsx'

// Sign a returning visitor back in before anything depends on it. The pages that need to know
// show "loading" until this settles.
void restoreSession()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
