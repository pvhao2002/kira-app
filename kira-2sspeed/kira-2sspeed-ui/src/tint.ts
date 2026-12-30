/** What CSS can do to a picture that is no more than a sum of its colours. */
type Step = readonly [name: 'grayscale' | 'sepia' | 'saturate' | 'brightness' | 'contrast', amount: number];

export interface Filter {
  id: string;
  name: string;
  steps: readonly Step[];
}

/** On the screen the browser puts them over the picture; for the saved one `apply` does the same, since not every browser lets a canvas do it. */
export const FILTERS: readonly Filter[] = [
  { id: 'goc', name: 'Gốc', steps: [] },
  { id: 'nang', name: 'Rực nắng', steps: [['sepia', 0.18], ['saturate', 1.55], ['contrast', 1.06], ['brightness', 1.05]] },
  { id: 'phim', name: 'Phim cũ', steps: [['sepia', 0.5], ['saturate', 0.85], ['contrast', 0.92], ['brightness', 1.06]] },
  { id: 'den-trang', name: 'Đen trắng', steps: [['grayscale', 1], ['contrast', 1.18]] },
];

export const css = (steps: readonly Step[]): string => steps.map(([name, v]) => `${name}(${v})`).join(' ');

/** Three rows of red, green, blue and a constant; colours from 0 to 1. */
type Matrix = number[];

/** From a mixture `m` at 0 to the colour itself at 1. */
const blend = (m: readonly number[], v: number): Matrix => {
  const at = (i: number): number => m[i] * (1 - v) + (i % 4 === 0 ? v : 0);
  return [at(0), at(1), at(2), 0, at(3), at(4), at(5), 0, at(6), at(7), at(8), 0];
};
const LUMA = [0.2126, 0.7152, 0.0722];
const GREY = [...LUMA, ...LUMA, ...LUMA];
const SEPIA = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131];

function one([name, v]: Step): Matrix {
  if (name === 'brightness') return [v, 0, 0, 0, 0, v, 0, 0, 0, 0, v, 0];
  if (name === 'contrast') return [v, 0, 0, (1 - v) / 2, 0, v, 0, (1 - v) / 2, 0, 0, v, (1 - v) / 2];
  if (name === 'saturate') return blend([0.213, 0.715, 0.072, 0.213, 0.715, 0.072, 0.213, 0.715, 0.072], v);
  return blend(name === 'sepia' ? SEPIA : GREY, 1 - v);
}

/** All steps in one. */
export function matrix(steps: readonly Step[]): Matrix {
  let m: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  for (const step of steps) {
    const n = one(step);
    m = m.map((_, k) => {
      const [row, col] = [Math.floor(k / 4) * 4, k % 4];
      return n[row] * m[col] + n[row + 1] * m[4 + col] + n[row + 2] * m[8 + col] + (col === 3 ? n[row + 3] : 0);
    });
  }
  return m;
}

/** On red, green, blue and alpha of every pixel. */
export function apply(data: Uint8ClampedArray, steps: readonly Step[]): void {
  if (!steps.length) return;
  const m = matrix(steps);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    data[i] = m[0] * r + m[1] * g + m[2] * b + m[3] * 255;
    data[i + 1] = m[4] * r + m[5] * g + m[6] * b + m[7] * 255;
    data[i + 2] = m[8] * r + m[9] * g + m[10] * b + m[11] * 255;
  }
}
