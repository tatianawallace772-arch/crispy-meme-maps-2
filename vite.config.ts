import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { askMiddleware } from './server/askMiddleware'

export default defineConfig({
  plugins: [react(), askMiddleware()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    port: 5173,
  },
  preview: { host: '0.0.0.0', allowedHosts: true },
})
