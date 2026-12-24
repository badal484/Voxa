import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * A strict Content Security Policy for production builds (dev needs inline scripts for hot
 * reload). The session token lives in sessionStorage, so blocking injected scripts matters.
 * `frame-ancestors` can't be set from a meta tag: the host must send it as a header too.
 */
function contentSecurityPolicy(): Plugin {
  const api = process.env.VITE_API_URL ? new URL(process.env.VITE_API_URL).origin : '';
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${api ? ` ${api}` : ''}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'voxa-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <meta name="referrer" content="no-referrer" />`,
      ),
  };
}

// In development the API runs on :4000; the proxy keeps requests same-origin.
export default defineConfig({
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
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
