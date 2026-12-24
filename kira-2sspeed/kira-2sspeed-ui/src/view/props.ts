import type { Kit, V } from './kit';
import { mix, tone } from './kit';
import type { Site } from './site';

/** Things that stand beside the road in more than one map. All sizes in metres, local z towards the road. */

type Rand = () => number;

export const pick = <T>(list: readonly T[], rand: Rand): T => list[Math.floor(rand() * list.length)];

export function palm(k: Kit, x: number, y: number, z: number, h: number, leaf: number, rand: Rand): void {
  const lean = (rand() - 0.5) * 2.4;
  const bend = (rand() - 0.5) * 2.4;
  k.at(x, y - 0.4, z, rand() * 6.3);
  let r = 0.34;
  for (let s = 0; s < 3; s++) {
    const [a, b] = [(s / 3) ** 1.6, ((s + 1) / 3) ** 1.6];
    const [p, q]: V[] = [[lean * a, (h * s) / 3, bend * a], [lean * b, (h * (s + 1)) / 3, bend * b]];
    const n = r * 0.84;
    for (let i = 0; i < 5; i++) {
      const [u, v] = [(i / 5) * 6.283, ((i + 1) / 5) * 6.283];
      k.quad(
        [p[0] + Math.sin(v) * r, p[1], p[2] + Math.cos(v) * r], [p[0] + Math.sin(u) * r, p[1], p[2] + Math.cos(u) * r],
        [q[0] + Math.sin(u) * n, q[1], q[2] + Math.cos(u) * n], [q[0] + Math.sin(v) * n, q[1], q[2] + Math.cos(v) * n],
        s % 2 ? 0x8b6b4a : 0x7a5c3e,
      );
    }
    r = n;
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283 + rand() * 0.4;
    const len = 2.9 + rand() * 1.1;
    const out = (d: number, side: number, up: number): V => [
      lean + Math.sin(a) * d + Math.cos(a) * side, h + up, bend + Math.cos(a) * d - Math.sin(a) * side,
    ];
    const c = i % 2 ? leaf : tone(leaf, 0.82);
    k.quad(out(0, 0.12, 0.1), out(len * 0.55, 0.5, 0.65), out(len, 0, -0.9), out(len * 0.55, 0, 0.8), tone(c, 0.8), c);
    k.quad(out(len * 0.55, -0.5, 0.65), out(0, -0.12, 0.1), out(len * 0.55, 0, 0.8), out(len, 0, -0.9), tone(c, 0.8), c);
  }
}

export function pine(k: Kit, x: number, y: number, z: number, h: number, leaf: number, rand: Rand): void {
  k.at(x, y - 0.5, z, rand() * 6.3);
  const dark = tone(leaf, 0.62);
  k.lathe(0, 0, 0, [[0.3, 0, 0x5a4030], [0.24, h * 0.28, 0x5a4030]], 5);
  k.lathe(0, h * 0.2, 0, [[h * 0.24, 0, dark], [0, h * 0.42, leaf]], 7);
  k.lathe(0, h * 0.42, 0, [[h * 0.18, 0, dark], [0, h * 0.36, leaf]], 7);
  k.lathe(0, h * 0.62, 0, [[h * 0.12, 0, dark], [0, h * 0.38, leaf]], 7);
}

export function bush(k: Kit, x: number, y: number, z: number, r: number, color: number, rand: Rand): void {
  k.at(x, y - r * 0.3, z);
  k.lathe(0, 0, 0, [[r * 0.8, 0, tone(color, 0.6)], [r, r * 0.55, color], [r * 0.6, r * 1.1, tone(color, 1.12)], [0, r * 1.35, tone(color, 1.2)]], 6, { by: 0.16, random: rand });
}

/** Round-topped tree. */
export function tree(k: Kit, x: number, y: number, z: number, h: number, leaf: number, rand: Rand): void {
  k.at(x, y - 0.4, z, rand() * 6);
  k.lathe(0, 0, 0, [[0.34, 0, 0x5b4636], [0.22, h * 0.55, 0x6b5340]], 5);
  const r = h * 0.34;
  k.lathe(0, h * 0.4, 0, [
    [0, 0, tone(leaf, 0.55)], [r * 0.85, r * 0.35, tone(leaf, 0.66)], [r, r * 0.95, leaf], [r * 0.62, r * 1.6, tone(leaf, 1.1)], [0, r * 1.95, tone(leaf, 1.18)],
  ], 7, { by: 0.13, random: rand });
}

/** Limestone tower rising from the sea, green on top. */
export function karst(k: Kit, x: number, y: number, z: number, r: number, h: number, rand: Rand): void {
  const rock = pick([0x9aa39a, 0xa9ab98, 0x8c9a98], rand);
  const green = pick([0x4f9a4a, 0x5fa548, 0x3f8a52], rand);
  k.at(x, y, z, rand() * 6);
  k.lathe(0, 0, 0, [
    [r * 0.86, 0, tone(rock, 0.62)], [r * 0.8, h * 0.05, tone(rock, 0.7)], [r, h * 0.2, rock], [r * 0.95, h * 0.45, tone(rock, 1.12)],
    [r * 0.84, h * 0.66, mix(rock, green, 0.55)], [r * 0.6, h * 0.86, green], [r * 0.26, h * 0.98, tone(green, 1.12)], [0, h, tone(green, 1.16)],
  ], 9, { by: 0.17, random: rand });
}

/** Paper lantern hanging from (x, y, z). */
export function lantern(glow: Kit, solid: Kit, p: V, r: number, color: number): void {
  glow.at(...p);
  glow.lathe(0, -r * 2, 0, [
    [r * 0.42, 0, tone(color, 0.8)], [r * 0.95, r * 0.5, color], [r, r, tone(color, 1.35)], [r * 0.95, r * 1.5, color], [r * 0.42, r * 2, tone(color, 0.8)],
  ], 7);
  solid.at(...p).lathe(0, -r * 2.5, 0, [[0.03, 0, 0xc8962c], [r * 0.16, r * 0.5, 0xc8962c]], 4);
}

export const LANTERNS = [0xff4a2e, 0xffb02e, 0xff6f9c, 0xffd64a, 0x5fd0ff, 0xff7a2a] as const;

/** A sagging line of lanterns across the road. */
export function lanternString(site: Site, i: number, up: number, count: number, r: number): void {
  const { solid, glow } = site.sector(i);
  const w = site.track.hw + 1.6;
  const at = (f: number): V => site.beside(i, -w + 2 * w * f, up - Math.sin(f * Math.PI) * 1.2);
  for (const d of [-w, w]) {
    const [x, y, z] = site.beside(i, d);
    solid.at(x, y, z, site.yaw(i)).box(0, -1.2, 0, 0.26, up + 1.5, 0.26, 0x5a3a2c);
  }
  for (let k = 0; k < count; k++) {
    const [a, b] = [at(k / count), at((k + 1) / count)];
    const t = site.track;
    const s: V = [t.tx[i] * 0.05, 0.05, t.tz[i] * 0.05];
    solid.raw().quad([a[0] + s[0], a[1], a[2] + s[2]], [b[0] + s[0], b[1], b[2] + s[2]], [b[0], b[1] + s[1], b[2]], [a[0], a[1] + s[1], a[2]], 0x3a2a26);
    solid.quad([b[0] - s[0], b[1], b[2] - s[2]], [a[0] - s[0], a[1], a[2] - s[2]], [a[0], a[1] + s[1], a[2]], [b[0], b[1] + s[1], b[2]], 0x3a2a26);
    if (k === 0) continue;
    const color = pick(LANTERNS, site.rand);
    lantern(glow, solid, a, r, color);
    site.flare([a[0], a[1] - r, a[2]], r * 7, tone(color, 0.42));
    if (k % 2 === 0) site.pool(i, -w + (2 * w * k) / count, 6.5, tone(color, 0.4));
  }
}

export function lamp(site: Site, i: number, side: number, h: number, post: number, light: number, size = 5): void {
  const { solid, glow } = site.sector(i);
  const [x, y, z] = site.beside(i, side * (site.track.hw + 1.7));
  const yaw = site.yaw(i) + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
  solid.at(x, y, z, yaw).box(0, -1.5, 0, 0.22, h + 1.5, 0.22, post).box(0, h, 0.9, 0.16, 0.14, 2, post);
  glow.at(x, y, z, yaw).box(0, h - 0.14, 1.7, 0.42, 0.14, 0.7, light, light, true);
  if (size <= 0) return;
  site.flare([x + Math.sin(yaw) * 1.7, y + h - 0.2, z + Math.cos(yaw) * 1.7], size, tone(light, 0.6));
  site.pool(i, side * (site.track.hw - 2), 9, tone(light, 0.5));
}

/** Low-poly cumulus, drawn once per map. */
export function cloud(k: Kit, x: number, y: number, z: number, size: number, color: number, rand: Rand): void {
  k.at(x, y, z, rand() * 6);
  const puffs = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < puffs; i++) {
    const r = size * (0.5 + rand() * 0.5) * (1 - Math.abs(i - puffs / 2) / puffs);
    k.lathe((i - puffs / 2) * size * 0.75, 0, (rand() - 0.5) * size * 0.5, [
      [0, 0, tone(color, 0.84)], [r, r * 0.16, tone(color, 0.9)], [r * 0.86, r * 0.52, tone(color, 0.96)], [0, r * 0.95, color],
    ], 7, { by: 0.12, random: rand });
  }
}

/** Jagged silhouettes all around, beyond the fog. */
export function ridge(k: Kit, cx: number, cz: number, radius: number, low: number, high: number, color: number, foot: number, rand: Rand): void {
  const n = 64;
  const tops = Array.from({ length: n }, () => low + rand() ** 1.6 * (high - low));
  k.raw();
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const at = (q: number, y: number): V => [cx + Math.sin((q / n) * 6.2832) * radius, y, cz + Math.cos((q / n) * 6.2832) * radius];
    k.quad(at(i, -30), at(j, -30), at(j, tops[j]), at(i, tops[i]), foot, color);
    // Seen from inside the ring.
    k.quad(at(j, -30), at(i, -30), at(i, tops[i]), at(j, tops[j]), foot, color);
  }
}

export function boat(k: Kit, x: number, y: number, z: number, yaw: number, size: number, hull: number, sail: number | null): void {
  k.at(x, y, z, yaw, size);
  const [l, w] = [4.2, 1.2];
  const deck = tone(hull, 1.2);
  for (const s of [-1, 1]) {
    const side = (a: V, b: V, c: V, d: V): void => void (s > 0 ? k.quad(a, b, c, d, tone(hull, 0.7), hull) : k.quad(b, a, d, c, tone(hull, 0.7), hull));
    side([s * w * 0.7, -0.3, -l * 0.8], [s * w * 0.7, -0.3, l * 0.7], [s * w, 0.8, l * 0.7], [s * w, 0.8, -l * 0.85]);
    side([s * w * 0.7, -0.3, l * 0.7], [0, 0.1, l * 1.1], [0, 1.2, l * 1.25], [s * w, 0.8, l * 0.7]);
  }
  k.quad([w, 0.8, -l * 0.85], [-w, 0.8, -l * 0.85], [-w * 0.7, -0.3, -l * 0.8], [w * 0.7, -0.3, -l * 0.8], hull);
  k.quad([w, 0.7, l * 0.7], [-w, 0.7, l * 0.7], [-w, 0.7, -l * 0.85], [w, 0.7, -l * 0.85], deck);
  k.tri([-w, 0.7, l * 0.7], [w, 0.7, l * 0.7], [0, 1.05, l * 1.2], deck);
  if (sail === null) {
    k.box(0, 0.7, -0.9, 1.6, 1.3, 2.6, 0x8a5a3a, 0xa8794f);
    return;
  }
  // Batwing sail with ribs.
  k.box(0, 0.7, 0.2, 0.16, 6.2, 0.16, 0x6b4a32);
  for (let i = 0; i < 4; i++) {
    const [y0, y1] = [1.4 + i * 1.3, 1.4 + (i + 1) * 1.3];
    const [f0, f1] = [2.6 - i * 0.35, 2.6 - (i + 1) * 0.35];
    const c = i % 2 ? sail : tone(sail, 0.86);
    k.quad([0.02, y0, f0], [0.02, y0, -f0 * 0.9], [0.02, y1, -f1 * 0.9], [0.02, y1, f1], c);
    k.quad([-0.02, y0, -f0 * 0.9], [-0.02, y0, f0], [-0.02, y1, f1], [-0.02, y1, -f1 * 0.9], c);
  }
}
