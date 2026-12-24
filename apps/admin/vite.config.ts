import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// In development the API runs on :4000; the proxy keeps requests same-origin.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/admin/v1': {
        target: process.env.VOXA_API_URL ?? 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  // An internal tool: one ~165 KB (gzip) bundle is fine.
  build: { sourcemap: false, target: 'es2022', chunkSizeWarningLimit: 800 },
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'] },
});
