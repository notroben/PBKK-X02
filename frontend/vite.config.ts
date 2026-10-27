import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The API only allows this exact origin (CORS_ORIGINS in backend/.env), so never fall back to another port.
  server: { port: 5173, strictPort: true },
})
