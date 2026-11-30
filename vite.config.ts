import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Untuk GitHub Pages repositori /app, set VITE_BASE_PATH=/app/ saat build.
  // Default '/' agar dev, preview, dan hosting root tetap berjalan.
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  server: { port: 5173, host: true },
})
