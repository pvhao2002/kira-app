import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { resolveConfig } from 'vite';
import { expect, it } from 'vitest';

it('comes as files, however small: the server forbids pages to fetch what is written into the code', async () => {
  const allowed = /connect-src ([^;]*)/.exec(readFileSync('nginx.conf', 'utf8'))![1];
  expect(allowed).toContain("'self'");
  expect(allowed).not.toContain('data:');
  const { build: { assetsInlineLimit: limit } } = await resolveConfig({}, 'build', 'production');
  const files = readdirSync('src/art', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(bin|webp)$/.test(f)).map((f) => join('src/art', f));
  expect(files.length).toBeGreaterThan(100);
  const inlined = files.filter((f) => (typeof limit === 'function' ? limit(f, readFileSync(f)) !== false : statSync(f).size < limit));
  expect(inlined).toEqual([]);
});
