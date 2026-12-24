import type { BufferGeometry } from 'three';
import { CARS, ITEMS, type BodyId, type Look } from '../shop/catalog';
import { Kit, mix, tone, type V } from './kit';

/** Right half of a cross-section, from the sill up to the bonnet or roof: [x, y]. */
type Rib = readonly [z: number, ...points: (readonly [x: number, y: number])[]];

const GLASS = 0x141c2c;
const TRIM = 0x23262e;
const CHROME = 0xc9d2da;

/** A stretch of the skin that shines: the headlights follow the shape of the nose. */
interface Lamp {
  kit: Kit;
  seg: number;
  strip: number;
  color: number;
}

/** Skins the ribs from tail to nose. `color` picks per stretch between two ribs and per strip, sill first. */
function loft(k: Kit, ribs: readonly Rib[], color: (seg: number, strip: number) => number, ends: number, lamp?: Lamp): void {
  const at = (r: Rib, p: number, side: number): V => {
    const [x, y] = r[p + 1] as readonly [number, number];
    return [x * side, y, r[0]];
  };
  const strips = ribs[0].length - 2;
  for (let s = 0; s + 1 < ribs.length; s++) {
    const [a, b] = [ribs[s], ribs[s + 1]];
    for (let p = 0; p < strips; p++) {
      const lit = lamp !== undefined && lamp.seg === s && lamp.strip === p;
      const c = lit ? lamp.color : color(s, p);
      const low = lit ? c : p === 0 ? tone(c, 0.72) : tone(c, 0.94);
      const kit = lit ? lamp.kit : k;
      kit.quad(at(a, p, 1), at(b, p, 1), at(b, p + 1, 1), at(a, p + 1, 1), low, c);
      kit.quad(at(b, p, -1), at(a, p, -1), at(a, p + 1, -1), at(b, p + 1, -1), low, c);
    }
    k.quad(at(a, strips, -1), at(a, strips, 1), at(b, strips, 1), at(b, strips, -1), color(s, strips));
  }
  const [tail, nose] = [ribs[0], ribs[ribs.length - 1]];
  for (let p = 0; p < strips; p++) {
    k.quad(at(tail, p, -1), at(tail, p, 1), at(tail, p + 1, 1), at(tail, p + 1, -1), tone(ends, 0.8), ends);
    k.quad(at(nose, p, 1), at(nose, p, -1), at(nose, p + 1, -1), at(nose, p + 1, 1), tone(ends, 0.8), ends);
  }
}

/** A flat patch on the tail (`way` -1) or the nose (1), mirrored to both sides. */
function pair(k: Kit, way: number, z: number, x0: number, x1: number, y0: number, y1: number, color: number, slant = 0): void {
  for (const s of [-1, 1]) {
    const [l, r] = s * way > 0 ? [s * Math.max(x0, x1), s * Math.min(x0, x1)] : [s * Math.min(x0, x1), s * Math.max(x0, x1)];
    const [a, b] = way > 0 ? [Math.max(l, r), Math.min(l, r)] : [Math.min(l, r), Math.max(l, r)];
    k.quad([a, y0, z], [b, y0, z], [b, y1, z - way * slant], [a, y1, z - way * slant], color);
  }
}

/** Dark wheel housings, so the wheels sit in the body instead of on it. */
function arches(k: Kit, w: Body['wheels'], x: number): void {
  for (const [z, r] of [[w.front, w.r], [w.rear, w.rear2 ?? w.r]]) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const at = (q: number): V => {
          const a = -0.25 + (q / 8) * (Math.PI + 0.5);
          return [s * x, r + Math.sin(a) * r * 1.17, z + Math.cos(a) * r * 1.17];
        };
        if (s > 0) k.tri([s * x, r, z], at(i + 1), at(i), 0x0b0d11);
        else k.tri([s * x, r, z], at(i), at(i + 1), 0x0b0d11);
      }
    }
  }
}

interface Body {
  /** Wheels: half track, front and rear axle, radius, width. */
  wheels: { x: number; front: number; rear: number; r: number; w: number; rear2?: number };
  exhausts: V[];
  /** Where roof items stand. */
  roof: V;
  half: { w: number; l: number };
  build(k: Kit, lights: Kit, paint: number): void;
}

/** Simple greenhouse: glass all round, painted roof. */
function cabin(k: Kit, paint: number, z: readonly [number, number, number, number], y0: number, y1: number, x0: number, x1: number, y0f = y0): void {
  loft(k, [
    [z[0], [x0, y0], [x0 * 0.98, y0 + 0.02]],
    [z[1], [x0, y0], [x1, y1]],
    [z[2], [x0, y0f], [x1, y1 + 0.01]],
    [z[3], [x0, y0f], [x0 * 0.98, y0f + 0.02]],
  ], (seg, strip) => (strip === 1 && seg === 1 ? paint : GLASS), GLASS);
  // Pillars, so the glass does not swallow the shape.
  for (const s of [-1, 1]) {
    const e = 0.045;
    for (const [a, b] of [[z[3], z[2]], [z[0], z[1]]] as const) {
      const bottom: V = [s * (x0 + 0.012), a > 0 || a === z[3] ? y0f : y0, a];
      const top: V = [s * (x1 + 0.012), y1, b];
      const way = a === z[3] ? 1 : -1;
      const q: [V, V, V, V] = [bottom, [bottom[0], bottom[1], bottom[2] - way * e * 2.6], [top[0], top[1], top[2] - way * e * 2.6], top];
      if (s * way > 0) k.quad(q[1], q[0], q[3], q[2], paint);
      else k.quad(q[0], q[1], q[2], q[3], paint);
    }
  }
}

function wing(k: Kit, z: number, y: number, span: number, chord: number, color: number, stand: number, plates = true): void {
  k.box(0, y, z, span * 2, 0.07, chord, color, tone(color, 1.15), true);
  for (const s of [-1, 1]) {
    k.box(s * span * 0.6, y - stand, z, 0.08, stand, chord * 0.5, TRIM);
    if (plates) k.box(s * span, y - 0.1, z, 0.06, 0.3, chord * 1.15, tone(color, 0.8), undefined, true);
  }
}

const BODIES: Record<BodyId, Body> = {
  // Cào Cào: small, upright, cheerful.
  hatch: {
    wheels: { x: 0.8, front: 1.22, rear: -1.16, r: 0.36, w: 0.26 },
    exhausts: [[0.45, 0.36, -1.98]],
    roof: [0, 1.5, -0.55],
    half: { w: 0.95, l: 1.95 },
    build(k, lights, paint) {
      loft(k, [
        [-1.92, [0.72, 0.3], [0.84, 0.62], [0.76, 0.9]],
        [-1.72, [0.82, 0.24], [0.94, 0.64], [0.84, 1.0]],
        [-0.7, [0.84, 0.22], [0.95, 0.64], [0.86, 1.02]],
        [0.75, [0.84, 0.22], [0.95, 0.62], [0.85, 0.96]],
        [1.55, [0.82, 0.24], [0.93, 0.6], [0.74, 0.86]],
        [1.93, [0.68, 0.3], [0.8, 0.54], [0.58, 0.7]],
      ], (_s, p) => (p === 0 ? tone(paint, 0.9) : paint), paint, { kit: lights, seg: 4, strip: 1, color: 0xfff4cf });
      arches(k, this.wheels, 0.955);
      cabin(k, paint, [-1.82, -1.42, 0.0, 0.92], 0.99, 1.47, 0.79, 0.62, 0.94);
      k.box(0, 1.46, -1.52, 1.24, 0.06, 0.34, tone(paint, 0.8), paint, true);
      k.box(0, 0.24, 1.9, 1.2, 0.2, 0.14, TRIM).box(0, 0.26, -1.92, 1.36, 0.22, 0.12, TRIM);
      k.box(0, 0.5, 1.9, 0.62, 0.12, 0.08, TRIM);
      pair(lights, -1, -1.93, 0.52, 0.8, 0.6, 0.88, 0xff2a22);
      k.box(0, 0.6, -1.93, 0.5, 0.14, 0.04, 0xf2f2ea);
      for (const s of [-1, 1]) k.box(s * 0.98, 0.98, 0.62, 0.18, 0.13, 0.16, paint);
    },
  },
  // Bọ Hung: cage, exposed engine, big tyres.
  buggy: {
    wheels: { x: 0.92, front: 1.36, rear: -1.24, r: 0.42, w: 0.36, rear2: 0.5 },
    exhausts: [[0.26, 0.86, -1.86], [-0.26, 0.86, -1.86]],
    roof: [0, 1.62, -0.42],
    half: { w: 1.08, l: 1.9 },
    build(k, lights, paint) {
      loft(k, [
        [-1.5, [0.5, 0.42], [0.62, 0.66], [0.52, 0.82]],
        [-0.7, [0.66, 0.34], [0.78, 0.66], [0.68, 0.92]],
        [0.5, [0.66, 0.34], [0.76, 0.62], [0.64, 0.86]],
        [1.3, [0.46, 0.4], [0.54, 0.6], [0.44, 0.74]],
        [1.92, [0.26, 0.46], [0.32, 0.56], [0.24, 0.62]],
      ], (_s, p) => (p === 0 ? TRIM : paint), paint);
      k.box(0, 0.62, -1.42, 0.66, 0.42, 0.62, 0x5a616b, CHROME).box(0, 1.04, -1.36, 0.36, 0.14, 0.36, 0xd8392a);
      for (const s of [-1, 1]) {
        k.box(s * 0.26, 0.8, -1.8, 0.13, 0.13, 0.5, CHROME, undefined, true);
        // Roll cage.
        for (const [a, b] of [[[0.66, 0.9, 0.62], [0.54, 1.56, 0.1]], [[0.54, 1.56, 0.1], [0.54, 1.56, -0.86]], [[0.54, 1.56, -0.86], [0.62, 0.86, -1.42]]] as [V, V][]) {
          const t = 0.05;
          const [p, q]: V[] = [[a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]]];
          k.quad([p[0] + t, p[1], p[2]], [p[0] - t, p[1], p[2]], [q[0] - t, q[1], q[2]], [q[0] + t, q[1], q[2]], paint);
          k.quad([p[0] - t, p[1], p[2]], [p[0] + t, p[1], p[2]], [q[0] + t, q[1], q[2]], [q[0] - t, q[1], q[2]], paint);
          k.quad([p[0], p[1] - t, p[2]], [p[0], p[1] + t, p[2]], [q[0], q[1] + t, q[2]], [q[0], q[1] - t, q[2]], tone(paint, 0.8));
          k.quad([p[0], p[1] + t, p[2]], [p[0], p[1] - t, p[2]], [q[0], q[1] - t, q[2]], [q[0], q[1] + t, q[2]], tone(paint, 0.8));
        }
        k.box(s * 0.92, 0.84, -1.24, 0.42, 0.06, 0.92, paint, undefined, true).box(s * 0.88, 0.76, 1.36, 0.36, 0.05, 0.76, paint, undefined, true);
      }
      k.box(0, 1.55, -0.38, 1.12, 0.05, 0.96, tone(paint, 0.85), paint, true).box(0, 0.7, -0.4, 0.96, 0.62, 0.32, TRIM);
      k.box(0, 1.6, 0.06, 0.94, 0.12, 0.1, TRIM);
      for (const x of [-0.33, -0.11, 0.11, 0.33]) lights.quad([x + 0.08, 1.61, 0.115], [x - 0.08, 1.61, 0.115], [x - 0.08, 1.71, 0.115], [x + 0.08, 1.71, 0.115], 0xfff0c0);
      pair(lights, 1, 1.62, 0.22, 0.4, 0.6, 0.74, 0xfff4cf, 0.02);
      pair(lights, -1, -1.52, 0.34, 0.58, 0.56, 0.7, 0xff2a22);
    },
  },
  // Chuồn Chuồn: light two-seater with a long bonnet.
  coupe: {
    wheels: { x: 0.84, front: 1.34, rear: -1.24, r: 0.36, w: 0.28 },
    exhausts: [[0.5, 0.32, -2.06], [-0.5, 0.32, -2.06]],
    roof: [0, 1.3, -0.62],
    half: { w: 0.96, l: 2.05 },
    build(k, lights, paint) {
      loft(k, [
        [-2.02, [0.72, 0.28], [0.84, 0.56], [0.7, 0.82]],
        [-1.72, [0.86, 0.2], [0.97, 0.6], [0.8, 0.92]],
        [-1.1, [0.86, 0.18], [0.99, 0.62], [0.82, 0.9]],
        [0.1, [0.84, 0.18], [0.93, 0.56], [0.8, 0.82]],
        [1.3, [0.84, 0.2], [0.97, 0.56], [0.72, 0.78]],
        [1.86, [0.72, 0.24], [0.84, 0.46], [0.56, 0.6]],
        [2.06, [0.5, 0.28], [0.58, 0.4], [0.4, 0.46]],
      ], (_s, p) => (p === 0 ? tone(paint, 0.88) : paint), paint, { kit: lights, seg: 5, strip: 1, color: 0xf2fbff });
      arches(k, this.wheels, 0.985);
      cabin(k, paint, [-1.62, -0.92, -0.24, 0.62], 0.88, 1.27, 0.74, 0.54, 0.8);
      k.box(0, 0.9, -1.94, 1.5, 0.05, 0.26, tone(paint, 0.85), paint, true);
      k.box(0, 0.2, 1.98, 1.1, 0.1, 0.2, TRIM).box(0, 0.22, -2.02, 1.3, 0.24, 0.12, TRIM);
      for (const s of [-1, 1]) {
        k.box(s * 0.5, 0.27, -2.06, 0.17, 0.12, 0.14, CHROME);
        k.box(s * 0.94, 0.86, 0.42, 0.18, 0.11, 0.14, paint);
        k.box(s * 0.9, 0.2, 0.02, 0.1, 0.12, 1.7, TRIM);
      }
      pair(lights, -1, -2.03, 0.3, 0.78, 0.62, 0.74, 0xff2a22);
    },
  },
  // Trâu Điên: wide hips, scoop, horns on the roof line.
  muscle: {
    wheels: { x: 0.9, front: 1.42, rear: -1.3, r: 0.4, w: 0.36, rear2: 0.43 },
    exhausts: [[0.62, 0.34, -2.16], [-0.62, 0.34, -2.16]],
    roof: [0, 1.42, -0.62],
    half: { w: 1.04, l: 2.15 },
    build(k, lights, paint) {
      loft(k, [
        [-2.12, [0.84, 0.3], [0.94, 0.66], [0.84, 0.96]],
        [-1.76, [0.92, 0.24], [1.05, 0.7], [0.92, 1.04]],
        [-0.9, [0.92, 0.22], [1.04, 0.7], [0.92, 1.02]],
        [0.5, [0.9, 0.22], [0.98, 0.66], [0.9, 0.96]],
        [1.6, [0.9, 0.24], [1.02, 0.66], [0.88, 0.94]],
        [2.12, [0.84, 0.28], [0.92, 0.62], [0.82, 0.86]],
      ], (_s, p) => (p === 0 ? tone(paint, 0.85) : paint), TRIM);
      arches(k, this.wheels, 1.045);
      cabin(k, paint, [-1.74, -1.08, -0.22, 0.52], 1.0, 1.4, 0.82, 0.64, 0.95);
      // Racing stripes over bonnet, roof and boot.
      const stripe = 0xf4efe2;
      for (const s of [-1, 1]) {
        k.quad([s * 0.24 - 0.1, 0.975, 0.56], [s * 0.24 + 0.1, 0.975, 0.56], [s * 0.24 + 0.1, 0.885, 2.1], [s * 0.24 - 0.1, 0.885, 2.1], stripe);
        k.quad([s * 0.24 - 0.1, 1.425, -1.06], [s * 0.24 + 0.1, 1.425, -1.06], [s * 0.24 + 0.1, 1.425, -0.24], [s * 0.24 - 0.1, 1.425, -0.24], stripe);
        k.box(s * 0.62, 0.26, -2.16, 0.2, 0.15, 0.2, CHROME);
        k.box(s * 1.0, 1.0, 0.36, 0.2, 0.13, 0.16, paint);
      }
      k.box(0, 0.95, 1.0, 0.72, 0.17, 0.9, tone(paint, 0.7), TRIM);
      k.box(0, 0.34, 2.12, 1.5, 0.4, 0.08, 0x15171c).box(0, 0.24, 2.14, 1.86, 0.12, 0.14, CHROME).box(0, 0.26, -2.14, 1.86, 0.14, 0.12, CHROME);
      k.box(0, 1.0, -2.04, 1.7, 0.09, 0.3, tone(paint, 0.85), paint, true);
      pair(lights, 1, 2.17, 0.5, 0.78, 0.46, 0.7, 0xfff4cf);
      for (const x of [0.36, 0.58, 0.8]) pair(lights, -1, -2.13, x - 0.08, x + 0.08, 0.66, 0.86, 0xff2a22);
    },
  },
  // Cá Mập: a wedge with a fin.
  wedge: {
    wheels: { x: 0.9, front: 1.42, rear: -1.28, r: 0.37, w: 0.34, rear2: 0.4 },
    exhausts: [[0.2, 0.46, -2.12], [-0.2, 0.46, -2.12]],
    roof: [0, 1.16, -0.36],
    half: { w: 1.03, l: 2.15 },
    build(k, lights, paint) {
      loft(k, [
        [-2.08, [0.84, 0.32], [0.98, 0.62], [0.9, 0.86]],
        [-1.7, [0.92, 0.18], [1.05, 0.6], [0.92, 0.94]],
        [-0.7, [0.92, 0.16], [1.04, 0.54], [0.84, 0.9]],
        [0.4, [0.88, 0.16], [0.94, 0.46], [0.78, 0.72]],
        [1.5, [0.9, 0.18], [1.0, 0.42], [0.72, 0.56]],
        [1.78, [0.86, 0.2], [0.94, 0.37], [0.68, 0.48]],
        [2.14, [0.8, 0.22], [0.84, 0.3], [0.62, 0.36]],
      ], (_s, p) => (p === 0 ? TRIM : paint), paint, { kit: lights, seg: 5, strip: 1, color: 0xe8f6ff });
      arches(k, this.wheels, 1.045);
      cabin(k, paint, [-1.36, -0.62, -0.2, 1.02], 0.86, 1.13, 0.7, 0.44, 0.64);
      // Dorsal fin and gills.
      k.box(0, 0.9, -1.36, 0.07, 0.46, 0.9, tone(paint, 0.8), paint);
      wing(k, -1.98, 1.14, 0.94, 0.4, TRIM, 0.28);
      for (const s of [-1, 1]) {
        for (let g = 0; g < 3; g++) k.box(s * 1.0, 0.36, -0.9 + g * 0.2, 0.08, 0.26, 0.09, 0x0d0f14);
        k.box(s * 0.93, 0.7, 0.66, 0.2, 0.1, 0.14, paint).box(s * 0.94, 0.16, 0.05, 0.12, 0.1, 1.9, TRIM);
      }
      k.box(0, 0.18, -2.1, 1.5, 0.22, 0.1, TRIM).box(0, 0.4, -2.1, 0.7, 0.14, 0.1, CHROME);
      lights.quad([-0.92, 0.7, -2.1], [0.92, 0.7, -2.1], [0.92, 0.77, -2.1], [-0.92, 0.77, -2.1], 0xff2a22);
    },
  },
  // Kiến Lửa: open wheels, needle nose.
  formula: {
    wheels: { x: 0.92, front: 1.5, rear: -1.34, r: 0.4, w: 0.36, rear2: 0.44 },
    exhausts: [[0, 0.62, -2.02]],
    roof: [0, 1.12, -0.86],
    half: { w: 1.08, l: 2.25 },
    build(k, lights, paint) {
      loft(k, [
        [-1.96, [0.18, 0.4], [0.24, 0.56], [0.16, 0.72]],
        [-1.2, [0.34, 0.2], [0.44, 0.56], [0.24, 0.98]],
        [-0.5, [0.62, 0.16], [0.68, 0.44], [0.3, 0.72]],
        [0.3, [0.58, 0.16], [0.58, 0.4], [0.32, 0.64]],
        [1.1, [0.28, 0.18], [0.32, 0.38], [0.22, 0.52]],
        [2.24, [0.12, 0.2], [0.14, 0.28], [0.1, 0.34]],
      ], (_s, p) => (p === 0 ? tone(paint, 0.7) : paint), paint);
      // Cockpit, helmet, air box.
      k.box(0, 0.62, -0.22, 0.42, 0.06, 0.66, 0x0d0f14);
      k.lathe(0, 0.62, -0.34, [[0.15, 0, 0xf4efe2], [0.18, 0.16, 0xf4efe2], [0.12, 0.3, 0xffc83a], [0, 0.34, 0xffc83a]], 8);
      k.box(0, 0.7, -0.17, 0.26, 0.09, 0.05, GLASS);
      k.box(0, 0.72, -0.86, 0.3, 0.4, 0.44, paint, tone(paint, 0.7));
      wing(k, -1.98, 1.02, 0.78, 0.42, tone(paint, 0.9), 0.4);
      k.box(0, 0.14, 2.08, 1.86, 0.06, 0.42, tone(paint, 0.9), paint, true);
      for (const s of [-1, 1]) {
        k.box(s * 0.92, 0.14, 2.08, 0.06, 0.24, 0.5, TRIM);
        k.box(s * 0.5, 0.34, 1.5, 0.82, 0.05, 0.08, TRIM, undefined, true).box(s * 0.5, 0.42, -1.34, 0.84, 0.06, 0.1, TRIM, undefined, true);
        k.box(s * 0.72, 0.16, -0.32, 0.3, 0.32, 1.1, tone(paint, 0.85), paint);
        k.box(s * 0.44, 0.7, 0.2, 0.16, 0.08, 0.08, TRIM);
      }
      lights.quad([-0.1, 0.44, -1.98], [0.1, 0.44, -1.98], [0.1, 0.58, -1.98], [-0.1, 0.58, -1.98], 0xff2a22);
      pair(lights, -1, -2.2, 0.62, 0.76, 1.06, 1.12, 0xff2a22);
      pair(lights, 1, 1.42, 0.12, 0.24, 0.42, 0.48, 0xe8f6ff, 0.04);
    },
  },
  // Đom Đóm: a glowing capsule with covered wheels.
  capsule: {
    wheels: { x: 0.8, front: 1.24, rear: -1.24, r: 0.36, w: 0.26 },
    exhausts: [[0.36, 0.5, -2.02], [-0.36, 0.5, -2.02]],
    roof: [0, 1.28, -0.2],
    half: { w: 1.0, l: 2.0 },
    build(k, lights, paint) {
      loft(k, [
        [-1.98, [0.5, 0.34], [0.62, 0.54], [0.4, 0.76]],
        [-1.6, [0.88, 0.2], [1.0, 0.52], [0.66, 0.92]],
        [-0.6, [0.92, 0.18], [1.02, 0.5], [0.72, 0.9]],
        [0.6, [0.92, 0.18], [1.02, 0.48], [0.7, 0.84]],
        [1.6, [0.86, 0.2], [0.98, 0.44], [0.56, 0.68]],
        [2.02, [0.46, 0.26], [0.54, 0.4], [0.3, 0.48]],
      ], (_s, p) => (p === 0 ? TRIM : paint), paint, { kit: lights, seg: 4, strip: 1, color: 0xf2fbff });
      arches(k, this.wheels, 0.985);
      // Bubble canopy.
      loft(k, [
        [-1.5, [0.5, 0.86], [0.4, 0.92]],
        [-0.9, [0.66, 0.86], [0.44, 1.2]],
        [0.1, [0.66, 0.84], [0.42, 1.26]],
        [0.9, [0.6, 0.78], [0.34, 1.04]],
        [1.4, [0.44, 0.7], [0.3, 0.76]],
      ], () => GLASS, GLASS);
      const neon = mix(paint, 0xffffff, 0.55);
      for (const s of [-1, 1]) {
        // Light line along the flank.
        const line = (z0: number, z1: number, y0: number, y1: number): void => {
          const x = s * 1.035;
          const q: [V, V, V, V] = [[x, y0, z0], [x, y1, z1], [x, y1 + 0.05, z1], [x, y0 + 0.05, z0]];
          if (s > 0) lights.quad(q[0], q[1], q[2], q[3], neon);
          else lights.quad(q[1], q[0], q[3], q[2], neon);
        };
        line(-1.5, 1.5, 0.53, 0.47);
        k.box(s * 0.36, 0.42, -1.98, 0.28, 0.18, 0.16, CHROME);
        lights.quad([s * 0.36 - 0.1, 0.45, -2.065], [s * 0.36 + 0.1, 0.45, -2.065], [s * 0.36 + 0.1, 0.57, -2.065], [s * 0.36 - 0.1, 0.57, -2.065], neon);
        // Tail fins.
        k.box(s * 0.78, 0.72, -1.66, 0.07, 0.42, 0.62, tone(paint, 0.85), paint);
      }
      lights.quad([-0.6, 0.66, -1.95], [0.6, 0.66, -1.95], [0.6, 0.72, -1.91], [-0.6, 0.72, -1.91], 0xff2a4a);
    },
  },
  // Rồng Lửa: horns, scales down the spine, gold trim.
  dragon: {
    wheels: { x: 0.94, front: 1.46, rear: -1.34, r: 0.4, w: 0.38, rear2: 0.44 },
    exhausts: [[0.5, 0.4, -2.22], [-0.5, 0.4, -2.22], [0.22, 0.44, -2.22], [-0.22, 0.44, -2.22]],
    roof: [0, 1.2, -0.5],
    half: { w: 1.08, l: 2.25 },
    build(k, lights, paint) {
      const gold = 0xe6b23a;
      loft(k, [
        [-2.18, [0.84, 0.34], [1.0, 0.64], [0.86, 0.9]],
        [-1.76, [0.96, 0.2], [1.1, 0.64], [0.94, 1.0]],
        [-0.8, [0.94, 0.17], [1.06, 0.58], [0.84, 0.94]],
        [0.4, [0.9, 0.17], [0.96, 0.5], [0.8, 0.78]],
        [1.5, [0.94, 0.18], [1.07, 0.5], [0.74, 0.7]],
        [2.0, [0.86, 0.2], [0.94, 0.38], [0.5, 0.52]],
        [2.24, [0.5, 0.24], [0.56, 0.32], [0.3, 0.4]],
      ], (_s, p) => (p === 0 ? TRIM : paint), paint, { kit: lights, seg: 5, strip: 1, color: 0xffd24a });
      arches(k, this.wheels, 1.07);
      cabin(k, paint, [-1.46, -0.8, -0.24, 0.94], 0.9, 1.18, 0.72, 0.48, 0.72);
      // Spine plates, growing towards the tail.
      for (let i = 0; i < 6; i++) {
        const z = -0.84 - i * 0.22;
        const h = 0.16 + i * 0.045;
        const y = 1.12 - i * 0.05;
        for (const s of [-1, 1]) {
          const q: [V, V, V] = [[0.03 * s, y, z + 0.13], [0.03 * s, y, z - 0.13], [0.03 * s, y + h, z - 0.2]];
          if (s > 0) k.tri(q[1], q[0], q[2], gold);
          else k.tri(q[0], q[1], q[2], gold);
        }
      }
      for (const s of [-1, 1]) {
        // Horns sweep back from the bonnet.
        const horn = (x: number, z: number, len: number): void => {
          const [a, b, c, d]: V[] = [[s * x - 0.07, 0.74, z], [s * x + 0.07, 0.74, z], [s * x, 0.74, z - 0.18], [s * (x + 0.16), 0.74 + len * 0.55, z - len]];
          k.tri(a, b, d, gold).tri(b, c, d, tone(gold, 0.8)).tri(c, a, d, tone(gold, 0.7));
          k.tri(b, a, d, gold).tri(c, b, d, tone(gold, 0.8)).tri(a, c, d, tone(gold, 0.7));
        };
        horn(0.42, 1.2, 0.8);
        horn(0.64, 1.04, 0.55);
        k.box(s * 0.98, 0.17, 0, 0.12, 0.08, 2.0, gold);
        // Swept wings over the rear wheels.
        const w: V[] = [[s * 0.9, 1.0, -1.2], [s * 1.36, 1.34, -2.2], [s * 0.86, 1.0, -2.1]];
        k.tri(w[0], w[1], w[2], tone(paint, 1.1)).tri(w[1], w[0], w[2], tone(paint, 0.7));
        k.box(s * 0.36, 0.3, -2.2, 0.42, 0.22, 0.16, gold);
      }
      wing(k, -2.1, 1.3, 0.84, 0.42, gold, 0.34, false);
      k.box(0, 0.2, 2.08, 1.3, 0.08, 0.3, gold).box(0, 0.2, -2.18, 1.8, 0.12, 0.1, TRIM);
      pair(lights, -1, -2.2, 0.36, 0.94, 0.66, 0.78, 0xff3a1a);
    },
  },
};

/** What sits on the roof; index 0 is nothing. */
const TOPS: ((k: Kit, lights: Kit, color: number, p: V) => void)[] = [
  () => {},
  // Nón lá.
  (k, _l, c, [x, y, z]) => {
    k.lathe(x, y - 0.02, z, [[0.78, 0, tone(c, 0.82)], [0.4, 0.27, c], [0, 0.56, tone(c, 1.2)]], 14);
    k.lathe(x, y - 0.03, z, [[0, 0, tone(c, 0.55)], [0.78, 0.012, tone(c, 0.55)]], 14);
    for (const s of [-1, 1]) k.box(x + s * 0.5, y - 0.36, z, 0.05, 0.4, 0.16, 0xd8392a);
  },
  // Lồng đèn on a bent pole.
  (k, l, c, [x, y, z]) => {
    k.box(x, y - 0.06, z - 0.3, 0.05, 0.92, 0.05, 0x6b4a32).box(x, y + 0.84, z - 0.02, 0.05, 0.05, 0.6, 0x6b4a32, undefined, true);
    l.lathe(x, y + 0.18, z + 0.24, [[0.12, 0, tone(c, 0.8)], [0.27, 0.14, c], [0.29, 0.29, tone(c, 1.35)], [0.27, 0.44, c], [0.12, 0.58, tone(c, 0.8)]], 9);
    k.box(x, y + 0.02, z + 0.24, 0.05, 0.16, 0.05, 0xe6b23a);
  },
  // Tai mèo.
  (k, _l, c, [x, y, z]) => {
    for (const s of [-1, 1]) {
      const [a, b, d, t]: V[] = [[x + s * 0.2, y - 0.03, z + 0.16], [x + s * 0.56, y - 0.03, z + 0.1], [x + s * 0.4, y - 0.03, z - 0.12], [x + s * 0.46, y + 0.42, z + 0.03]];
      const f = (p: V, q: V, r: V, col: number): void => void (s > 0 ? k.tri(q, p, r, col) : k.tri(p, q, r, col));
      f(a, b, t, c);
      f(b, d, t, tone(c, 0.8));
      f(d, a, t, tone(c, 0.8));
      const pink = 0xff8fb0;
      f([x + s * 0.27, y, z + 0.168], [x + s * 0.5, y, z + 0.13], [x + s * 0.445, y + 0.3, z + 0.065], pink);
    }
  },
  // Ổ bánh mì, sliced open.
  (k, _l, c, [x, y, z]) => {
    const half = (y0: number, f: number, col: number): void => {
      for (let i = 0; i < 6; i++) {
        const [z0, z1] = [-0.84 + i * 0.28, -0.56 + i * 0.28];
        const r = (q: number): number => 0.3 * Math.sqrt(Math.max(0.04, 1 - (q / 0.92) ** 2));
        const [a, b] = [r(z0), r(z1)];
        k.quad([x - a, y0, z + z0], [x + a, y0, z + z0], [x + b, y0, z + z1], [x - b, y0, z + z1], tone(col, 0.7));
        k.quad([x + b, y0, z + z1], [x + a, y0, z + z0], [x - a, y0, z + z0], [x - b, y0, z + z1], tone(col, 0.7));
        for (const s of [-1, 1]) {
          const q: V[] = [[x + s * a, y0, z + z0], [x + s * b, y0, z + z1], [x + s * b * 0.6, y0 + f, z + z1], [x + s * a * 0.6, y0 + f, z + z0]];
          if (s > 0) k.quad(q[0], q[1], q[2], q[3], tone(col, 0.85), col);
          else k.quad(q[1], q[0], q[3], q[2], tone(col, 0.85), col);
        }
        k.quad([x - a * 0.6, y0 + f, z + z0], [x + a * 0.6, y0 + f, z + z0], [x + b * 0.6, y0 + f, z + z1], [x - b * 0.6, y0 + f, z + z1], i % 2 ? tone(col, 1.12) : tone(col, 1.02));
      }
    };
    half(y - 0.02, 0.17, c);
    k.box(x, y + 0.13, z, 0.62, 0.05, 1.5, 0x6fbf3a, undefined, true).box(x + 0.05, y + 0.17, z, 0.5, 0.05, 1.4, 0xd85a4a, undefined, true).box(x - 0.08, y + 0.21, z, 0.42, 0.04, 1.3, 0xffa02e, undefined, true);
    half(y + 0.24, 0.2, c);
  },
  // Ván lướt on a rack.
  (k, _l, c, [x, y, z]) => {
    for (const s of [-0.5, 0.5]) k.box(x, y - 0.04, z + s, 1.1, 0.09, 0.07, 0x3a3f48);
    const n = 8;
    const w = (i: number): number => 0.31 * Math.sin(Math.PI * Math.min(1, 0.1 + (i / n) * 0.86)) ** 0.62;
    for (let i = 0; i < n; i++) {
      const [z0, z1] = [z - 1.15 + (i * 2.4) / n, z - 1.15 + ((i + 1) * 2.4) / n];
      const [a, b] = [w(i), w(i + 1)];
      const lift = (q: number): number => y + 0.07 + 0.14 * Math.max(0, (q - z - 0.5) / 0.75) ** 2;
      const [h0, h1] = [lift(z0), lift(z1)];
      const col = i === 3 || i === 4 ? 0xfff4d6 : c;
      k.quad([x - a, h0 + 0.05, z0], [x + a, h0 + 0.05, z0], [x + b, h1 + 0.05, z1], [x - b, h1 + 0.05, z1], col);
      k.quad([x + b, h1, z1], [x + a, h0, z0], [x - a, h0, z0], [x - b, h1, z1], tone(c, 0.6));
      k.quad([x + a, h0, z0], [x + b, h1, z1], [x + b, h1 + 0.05, z1], [x + a, h0 + 0.05, z0], 0xf4f4f0);
      k.quad([x - b, h1, z1], [x - a, h0, z0], [x - a, h0 + 0.05, z0], [x - b, h1 + 0.05, z1], 0xf4f4f0);
    }
  },
  // Vương miện.
  (k, l, c, [x, y, z]) => {
    const n = 7;
    const p = (i: number, r: number, h: number): V => [x + Math.sin((i / n) * 6.2832) * r, y + h, z + Math.cos((i / n) * 6.2832) * r];
    for (let i = 0; i < n; i++) {
      const [a, b, m]: V[] = [p(i, 0.36, 0), p(i + 1, 0.36, 0), p(i + 0.5, 0.44, 0.46)];
      const [u, v] = [p(i, 0.38, 0.2), p(i + 1, 0.38, 0.2)];
      k.quad(b, a, u, v, tone(c, 0.75), c).quad(a, b, v, u, tone(c, 0.6), tone(c, 0.7));
      k.tri(v, u, m, c, c, tone(c, 1.3)).tri(u, v, m, tone(c, 0.7));
      const [gx, gy, gz] = p(i + 0.5, 0.45, 0.46);
      l.lathe(gx, gy - 0.03, gz, [[0, 0, 0xff4f7a], [0.05, 0.05, 0xff7fa0], [0, 0.1, 0xffd0dc]], 5);
    }
  },
];

export interface CarShape {
  /** Paint, trim and roof item in one mesh. */
  solid: BufferGeometry;
  /** Lamps and anything else that shines by itself. */
  lights: BufferGeometry;
  wheels: Body['wheels'];
  exhausts: V[];
  half: Body['half'];
  paint: number;
}

const known = <T>(list: readonly T[], i: number): T => list[i] ?? list[0];

/** The car as bought and dressed. Indexes this version does not know fall back to the free item. */
export function shapeOf(look: Look): CarShape {
  const car = known(CARS, look[0]);
  const paint = known(ITEMS.paint, look[1]).color ?? car.color;
  const top = known(ITEMS.top, look[5]);
  const body = BODIES[car.body];
  const solid = new Kit().at(0, 0, 0);
  const lights = new Kit().at(0, 0, 0);
  body.build(solid, lights, paint);
  TOPS[ITEMS.top.indexOf(top)](solid, lights, top.color ?? 0, body.roof);
  return { solid: solid.geometry()!, lights: lights.geometry()!, wheels: body.wheels, exhausts: body.exhausts, half: body.half, paint };
}

/** Unit wheel: radius 1, width 1, axle along x. Shared by every car. */
export function wheelGeometry(): BufferGeometry {
  const k = new Kit().at(0, 0, 0);
  const tyre = 0x191b20;
  const n = 14;
  const ring = (i: number, r: number, x: number): V => [x, Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r];
  for (let i = 0; i < n; i++) {
    k.quad(ring(i, 1, 0.5), ring(i + 1, 1, 0.5), ring(i + 1, 1, -0.5), ring(i, 1, -0.5), i % 2 ? tyre : 0x22252b);
    for (const s of [-1, 1]) {
      const x = s * 0.5;
      const a = [ring(i, 1, x), ring(i + 1, 1, x), ring(i + 1, 0.68, x), ring(i, 0.68, x)] as const;
      const rim = [ring(i, 0.68, x), ring(i + 1, 0.68, x), [x * 0.86, 0, 0] as V] as const;
      const spoke = Math.floor((i / n) * 7) % 2 === 0 ? 0xd6dde4 : 0x4a515b;
      if (s > 0) {
        k.quad(a[1], a[0], a[3], a[2], tyre);
        k.tri(rim[1], rim[0], rim[2], spoke);
      } else {
        k.quad(a[0], a[1], a[2], a[3], tyre);
        k.tri(rim[0], rim[1], rim[2], spoke);
      }
    }
  }
  return k.geometry()!;
}
