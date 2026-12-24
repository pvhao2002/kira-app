import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const at = (name: string): URL => new URL(`../public/${name}`, import.meta.url);

describe('the game on a home screen', () => {
  const manifest = JSON.parse(readFileSync(at('manifest.json'), 'utf8')) as { display: string; orientation: string; icons: { src: string; sizes: string }[] };

  it('opens on the whole screen, wide', () => {
    expect([manifest.display, manifest.orientation]).toEqual(['fullscreen', 'landscape']);
  });

  it('has its pictures, in the sizes it says', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    for (const [, file] of page.matchAll(/href="\.\/([^"]+)"/g)) expect(existsSync(at(file)), file).toBe(true);
    for (const { src, sizes } of manifest.icons) {
      const png = readFileSync(at(src));
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
    }
  });
});
