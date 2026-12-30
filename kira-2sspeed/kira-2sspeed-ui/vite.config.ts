import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  // three.js is most of it, and there is nothing to show without it.
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
  server: { proxy: { '/ws': { target: 'ws://127.0.0.1:8092', ws: true }, '/api': 'http://127.0.0.1:8092', '/thach-dau': 'http://127.0.0.1:8092' } },
  test: { include: ['src/**/*.test.ts'] },
});
