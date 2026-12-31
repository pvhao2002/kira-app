import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  // three.js is most of it, and there is nothing to show without it.
  // The art stays in files however small it is: nginx.conf forbids pages to fetch what is written into the code.
  build: { target: 'es2022', chunkSizeWarningLimit: 800, assetsInlineLimit: (file) => (/\.(bin|webp)$/.test(file) ? false : undefined) },
  server: { proxy: { '/ws': { target: 'ws://127.0.0.1:8092', ws: true }, '/api': 'http://127.0.0.1:8092', '/thach-dau': 'http://127.0.0.1:8092' } },
  test: { include: ['src/**/*.test.ts'] },
});
