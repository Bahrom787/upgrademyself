import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  // Outside addresses, each used only when the user asks for it:
  //  - api.github.com: a read-only look at a public repository;
  //  - localhost: a local AI server (LM Studio, Ollama, any OpenAI-compatible one);
  //  - openrouter.ai: a cloud AI provider, only after explicit consent.
  // More origins for a self-hosted AI server can be added at build time (SYSTEM_AI_ORIGINS).
  `connect-src 'self' https://api.github.com http://localhost:* http://127.0.0.1:* https://openrouter.ai ${
    process.env.SYSTEM_AI_ORIGINS ?? ''
  }`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

/** Adds a strict Content-Security-Policy to production builds (dev needs inline HMR scripts). */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'system-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  // Relative asset paths: the same build runs from a web server, Tauri and Capacitor.
  base: './',
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2022', sourcemap: true },
  test: { include: ['test/**/*.test.ts'] },
});
