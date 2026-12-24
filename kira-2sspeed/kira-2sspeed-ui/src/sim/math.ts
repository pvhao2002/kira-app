export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 0 at `a`, 1 at `b`, smooth in between (a may be larger than b). */
export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Any angle to (-π, π]. */
export function wrapAngle(a: number): number {
  a %= Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a <= -Math.PI ? a + Math.PI * 2 : a;
}

/** Share of a gap closed in `dt` seconds at `rate` per second, independent of the frame rate. */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Small fast seeded generator (mulberry32), 0 ≤ v < 1. Same seed, same map on every machine. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
