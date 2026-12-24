import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Texture } from 'three';
import { rng } from '../sim/math';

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

export const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

export interface RoadLook {
  base: number;
  /** Centre dashes and edge lines. */
  line: number;
  edge: number;
  stone?: boolean;
  /** Edge lines that shine at night. */
  neon?: boolean;
}

/** One 16 m stretch of road, the full width across. */
export function roadTexture(look: RoadLook, width: number): Texture {
  const size = 512;
  const t = canvasTexture(size, size, (g) => {
    const random = rng(11);
    const px = size / width;
    g.fillStyle = css(look.base);
    g.fillRect(0, 0, size, size);
    if (look.stone) {
      const rows = 20;
      const h = size / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = -1; c < 17; c++) {
          const w = size / 16;
          g.fillStyle = `rgba(${random() < 0.5 ? '255,235,215' : '20,10,20'},${0.05 + random() * 0.09})`;
          g.fillRect((c + (r % 2) * 0.5) * w + 1.5, r * h + 1.5, w - 3, h - 3);
        }
      }
    } else {
      for (let i = 0; i < 5200; i++) {
        g.fillStyle = `rgba(${random() < 0.5 ? '255,255,255' : '0,0,0'},${random() * 0.07})`;
        g.fillRect(random() * size, random() * size, 2 + random() * 2, 2 + random() * 3);
      }
      // Two darker tracks per lane where tyres run.
      for (const at of [0.17, 0.33, 0.67, 0.83]) {
        const grad = g.createLinearGradient((at - 0.05) * size, 0, (at + 0.05) * size, 0);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.5, 'rgba(0,0,0,.07)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect((at - 0.05) * size, 0, 0.1 * size, size);
      }
    }
    g.fillStyle = css(look.line);
    g.globalAlpha = 0.85;
    g.fillRect(size / 2 - 0.12 * px, 0, 0.24 * px, size * 0.45);
    g.globalAlpha = 1;
    g.fillStyle = css(look.edge);
    for (const x of [0.55, width - 0.85]) g.fillRect(x * px, 0, 0.3 * px, size);
    if (look.neon) {
      for (const [from, to] of [[0, 2.4], [width, width - 2.4]]) {
        const grad = g.createLinearGradient(from * px, 0, to * px, 0);
        grad.addColorStop(0, `${css(look.edge)}aa`);
        grad.addColorStop(1, `${css(look.edge)}00`);
        g.fillStyle = grad;
        g.fillRect(Math.min(from, to) * px, 0, 2.4 * px, size);
      }
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Words on shop signs. White on clear, so every sign can have its own colour. */
export const SIGNS = [
  'PHỞ', 'CÀ PHÊ', 'BÁNH MÌ', 'TRÀ ĐÁ', 'CHÈ', 'BÚN BÒ', 'SỬA XE', 'KARAOKE',
  'CƠM TẤM', 'NHÀ NGHỈ', 'VÁ LỐP', 'TẠP HÓA', 'BIA HƠI', 'KIRA 2S', 'NƯỚC MÍA', 'XÔI',
] as const;
const SIGN_COLS = 4;
const SIGN_ROWS = 4;

/** Texture rectangle of a word, inset so neighbours do not bleed in. */
export function signUv(index: number): [number, number, number, number] {
  const c = index % SIGN_COLS;
  const r = Math.floor(index / SIGN_COLS) % SIGN_ROWS;
  return [(c + 0.02) / SIGN_COLS, 1 - (r + 0.96) / SIGN_ROWS, (c + 0.98) / SIGN_COLS, 1 - (r + 0.04) / SIGN_ROWS];
}

export function signTexture(font: string): Texture {
  return canvasTexture(1024, 512, (g) => {
    const w = 1024 / SIGN_COLS;
    const h = 512 / SIGN_ROWS;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    SIGNS.forEach((word, i) => {
      let size = 78;
      do g.font = `800 ${size}px ${font}`; while (g.measureText(word).width > w * 0.88 && --size > 10);
      g.fillText(word, ((i % SIGN_COLS) + 0.5) * w, (Math.floor(i / SIGN_COLS) + 0.54) * h);
    });
  });
}

/** Eight by eight windows of a tower at night, some of them lit. */
export function windowTexture(): Texture {
  const t = canvasTexture(256, 256, (g) => {
    const random = rng(5);
    g.fillStyle = '#10122b';
    g.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const lit = random();
        g.fillStyle = lit < 0.5 ? `rgba(120,130,190,${0.08 + random() * 0.1})` : `rgba(255,255,255,${0.35 + random() * 0.65})`;
        g.fillRect(c * 32 + 6, r * 32 + 7, 20, 17);
      }
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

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
