import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  server: { proxy: { '/ws': { target: 'ws://127.0.0.1:8092', ws: true } } },
  test: { include: ['src/**/*.test.ts'] },
});
