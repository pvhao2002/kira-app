import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Texture } from 'three';
import { clamp, lerp, rng, smoothstep } from '../sim/math';

/** Draws a texture at load time. Without a DOM (tests) the texture stays blank. */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  if (typeof document === 'undefined') return new Texture();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  return t;
}

export const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';

export const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

/** Soft round spot: lamp glow, smoke, shadows, underglow. */
export function spotTexture(): Texture {
  return canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

/** A ball of smoke: how thick it is in the alpha, light and shade inside it in the colour. */
export function puffTexture(): Texture {
  const size = 128;
  return canvasTexture(size, size, (g) => {
    const random = rng(41);
    const image = g.createImageData(size, size);
    // Smooth noise from four grids, each twice as fine as the one before.
    const field = (): Float32Array => {
      const out = new Float32Array(size * size);
      for (let cells = 4, weight = 0.5; cells <= 32; cells *= 2, weight *= 0.55) {
        const grid = Float32Array.from({ length: (cells + 1) ** 2 }, random);
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const [u, v] = [(x / size) * cells, (y / size) * cells];
            const [i, j] = [Math.floor(u), Math.floor(v)];
            const [a, b] = [smoothstep(0, 1, u - i), smoothstep(0, 1, v - j)];
            const at = j * (cells + 1) + i;
            out[y * size + x] += weight * lerp(lerp(grid[at], grid[at + 1], a), lerp(grid[at + cells + 1], grid[at + cells + 2], a), b);
          }
        }
      }
      return out;
    };
    const thick = field();
    const shade = field();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
        const a = clamp(1.25 * (1 - r * r) * (0.25 + 1.3 * (thick[i] - 0.18)), 0, 1) * smoothstep(1, 0.72, r);
        const c = clamp(0.62 + 0.55 * (shade[i] - 0.4) + 0.22 * (1 - y / size), 0, 1) * 255;
        image.data.set([c, c, c, a * 255], i * 4);
      }
    }
    g.putImageData(image, 0, 0);
  });
}
