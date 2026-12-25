import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  server: {
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:3000',
      },
    },
  },
  preview: {
    allowedHosts: process.env.PREVIEW_ALLOWED_HOST
      ? [process.env.PREVIEW_ALLOWED_HOST]
      : undefined,
    proxy: process.env.PREVIEW_API_PROXY_TARGET
      ? { '/api': { target: process.env.PREVIEW_API_PROXY_TARGET } }
      : undefined,
  },
});
