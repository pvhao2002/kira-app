import { clamp, rng } from './math';
import { sample, type Track } from './track';

export interface Place {
  /** Metres along the road and to the right of its middle. */
  s: number;
  d: number;
}

/** Metres free after the start and before the finish. */
const [AFTER, BEFORE] = [90, 40];
const EDGE = 1.6;

/** A row of `wide` things every `every` metres, `gap` apart, sometimes left and sometimes right. */
export function rows(t: Track, every: number, wide: number, gap: number, seed: number): Place[] {
  const random = rng(seed);
  const count = Math.max(4, Math.round((t.span - AFTER - BEFORE) / every));
  const step = (t.span - AFTER - BEFORE) / count;
  return Array.from({ length: count }, (_, n) => {
    const s = t.start + AFTER + (n + 0.2 + random() * 0.6) * step;
    const free = t.hw[sample(t, Math.round(s / t.ds))] - EDGE;
    const near = Math.min(gap, (2 * free) / wide);
    const reach = Math.max(0, free - ((wide - 1) / 2) * near);
    const middle = clamp((random() - 0.5) * 2.4, -1, 1) * reach;
    return Array.from({ length: wide }, (_, k) => ({ s, d: middle + (k - (wide - 1) / 2) * near }));
  }).flat();
}

/** Things to drive over. A vehicle takes the first one it touches; it is back after a while. */
export class Pickups {
  /** x, y, z of each. */
  readonly at: Float32Array;
  readonly count: number;
  private readonly gone: Float64Array;

  constructor(t: Track, places: readonly Place[], private readonly backMs: number, private readonly reach = 1.9) {
    this.count = places.length;
    this.gone = new Float64Array(places.length).fill(-Infinity);
    this.at = new Float32Array(places.length * 3);
    places.forEach(({ s, d }, i) => {
      const k = sample(t, Math.round(s / t.ds));
      this.at.set([t.x[k] - t.tz[k] * d, t.y[k], t.z[k] + t.tx[k] * d], i * 3);
    });
  }

  there(i: number, ms: number): boolean {
    return ms >= this.gone[i] && ms > -Infinity;
  }

  /** Which one is taken by a vehicle at x, y, z, or -1. */
  take(x: number, y: number, z: number, ms: number): number {
    const { at, reach } = this;
    for (let i = 0; i < this.count; i++) {
      const dx = at[i * 3] - x;
      const dz = at[i * 3 + 2] - z;
      if (dx * dx + dz * dz > reach * reach || Math.abs(at[i * 3 + 1] - y) > 2.5 || !this.there(i, ms)) continue;
      this.clear(i, ms);
      return i;
    }
    return -1;
  }

  /** Somebody else has it. */
  clear(i: number, ms: number): void {
    this.gone[i] = ms + this.backMs;
  }
}
