import { Group } from 'three';
import { lerp, smoothstep } from '../sim/math';
import type { ThemeId } from '../sim/track';
import { Kit, mix, tone, type V } from './kit';
import { boat, bush, cloud, karst, lamp, lantern, LANTERNS, lanternString, palm, pick, pine, ridge, tree } from './props';
import { fixed, flat, noise, shining, type Lie, type Site } from './site';
import { SIGNS, type RoadLook } from './textures';

export interface WallLook {
  height: number;
  color: number;
  top: number;
  /** A shining stripe along the inside. */
  light?: number;
}

/** Everything that makes one map look unlike the others. Colours are sRGB hex. */
export interface Theme {
  night?: boolean;
  /** Stretches of the lap on pillars, as fractions. */
  bridges: readonly (readonly [number, number])[];
  sky: { top: number; middle: number; low: number; disc?: { color: number; size: number; at?: V }; stars?: boolean };
  fog: { color: number; near: number; far: number };
  light: { sky: number; ground: number; ambient: number; sun: number; strength: number; from: V };
  road: RoadLook;
  /** `k` counts wall pieces of about 4 m. */
  wall(k: number, side: number, bend: number): WallLook;
  /** Embankment, bridge deck and pillars. */
  bank: number;
  gate: number;
  glow: number;
  water?: { y: number; color: number; shine: number };
  shape(lie: Lie): number;
  paint(h: number, steep: number, x: number, z: number, jitter: number): number;
  build(site: Site, detail: number): void;
}

/** Yaw that looks at the road from its right (`side` 1) or left edge. */
const facing = (site: Site, i: number, side: number): number => site.yaw(i) + (side > 0 ? Math.PI / 2 : -Math.PI / 2);

function backdrop(site: Site, low: number, high: number, color: number, foot: number, radius = 620): void {
  const t = site.track;
  const [cx, cz] = [t.x.reduce((a, b) => a + b) / t.n, t.z.reduce((a, b) => a + b) / t.n];
  const k = new Kit();
  ridge(k, cx, cz, radius, low, high, color, foot, site.rand);
  const mesh = shining(k);
  mesh.material.fog = false;
  mesh.renderOrder = -5;
  site.add(fixed(mesh));
}

function clouds(site: Site, count: number, color: number, y: number, size: number, from = 260, to = 560): void {
  const k = new Kit();
  for (let i = 0; i < count; i++) {
    const a = site.rand() * 6.283;
    const r = from + site.rand() * (to - from);
    cloud(k, Math.sin(a) * r, y + site.rand() * y * 0.7, Math.cos(a) * r, size * (0.7 + site.rand()), color, site.rand);
  }
  const mesh = shining(k);
  mesh.material.fog = false;
  mesh.renderOrder = -4;
  site.add(fixed(mesh));
}

// --- Phố Lồng Đèn ------------------------------------------------------------------------------------------------------

const WALLS = [0xe2a83c, 0xd98f3a, 0xe7bd6a, 0xc97a4a, 0x7fa08a, 0xd8c49a, 0xb9603f] as const;

function oldHouse(site: Site, i: number, side: number, d: number, w: number, depth: number, floors: number): void {
  const { solid, glow } = site.sector(i);
  const { rand } = site;
  const [x, , z] = site.beside(i, side * d);
  const y = site.track.y[i] - 0.3;
  const yaw = facing(site, i, side);
  const wall = pick(WALLS, rand);
  const roof = pick([0x5a3a34, 0x4d3431, 0x6a4038], rand);
  const h = floors * 3.3 + 0.5;
  const front = depth / 2;
  solid.at(x, y, z, yaw).box(0, -2, 0, w, h + 2, depth, wall);
  solid.roof(0, h, 0, w, 2.1, depth, roof, tone(wall, 0.85), 0.7);
  // Shutters and doors in dark wood, a tiled canopy above them.
  solid.box(0, 0, front, w * 0.86, 2.7, 0.14, 0x5b3423, 0x7a4a30);
  solid.quad([w / 2, 2.9, front + 1.5], [-w / 2, 2.9, front + 1.5], [-w / 2, 3.6, front], [w / 2, 3.6, front], tone(roof, 0.9), tone(roof, 1.15));
  solid.quad([-w / 2, 2.86, front + 1.5], [w / 2, 2.86, front + 1.5], [w / 2, 3.56, front], [-w / 2, 3.56, front], tone(roof, 0.5));
  glow.at(x, y, z, yaw);
  const lit = rand() < 0.75;
  if (lit) glow.quad([w * 0.2, 0.1, front + 0.09], [-w * 0.2, 0.1, front + 0.09], [-w * 0.2, 2.5, front + 0.09], [w * 0.2, 2.5, front + 0.09], 0xffa03c, 0xffd98a);
  for (let f = 1; f < floors; f++) {
    solid.box(0, f * 3.3 + 0.35, front + 0.45, w * 0.9, 0.16, 0.9, 0x6b4028);
    solid.box(0, f * 3.3 + 0.95, front + 0.86, w * 0.9, 0.1, 0.08, 0x6b4028);
    for (const s of [-1, 1]) {
      const wx = s * w * 0.24;
      const on = rand() < 0.7;
      const q = on ? glow : solid;
      q.quad([wx + 0.6, f * 3.3 + 0.9, front + 0.05], [wx - 0.6, f * 3.3 + 0.9, front + 0.05], [wx - 0.6, f * 3.3 + 2.5, front + 0.05], [wx + 0.6, f * 3.3 + 2.5, front + 0.05], on ? 0xffb24f : 0x4a3038, on ? 0xffe0a0 : 0x5a3a40);
    }
  }
  const world = (lx: number, ly: number, lz: number): V => [x - lx * Math.cos(yaw) + lz * Math.sin(yaw), y + ly, z + lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  if (rand() < 0.4) {
    site.sign(i, world(0, 3.75, front + (floors > 1 ? 1 : 0.35)), yaw, w * 0.62, 1, pick([0x8c1f1a, 0x2c4a3a, 0x5a2c16], rand), 0xffd98a);
  }
  if (rand() < 0.55) {
    const color = pick(LANTERNS, rand);
    for (const s of [-1, 1]) lantern(glow, solid, world(s * w * 0.36, 2.5, front + 1.4), 0.34, color);
    site.flare(world(0, 2.2, front + 1.4), 4.5, tone(color, 0.35));
  }
}

const den: Theme = {
  night: true,
  bridges: [[0.445, 0.572]],
  sky: { top: 0x1b1f4e, middle: 0x7a3f86, low: 0xff9a5c, disc: { color: 0xffe2b0, size: 0.07, at: [-0.8, 0.2, -0.45] } },
  fog: { color: 0xc06a72, near: 70, far: 460 },
  light: { sky: 0xb59ae0, ground: 0x6a4638, ambient: 0.62, sun: 0xffb478, strength: 0.62, from: [-0.75, 0.5, -0.42] },
  road: { base: 0x7d6f72, line: 0xf0d9a8, edge: 0xe9cf9a, stone: true },
  wall: (k) => ({ height: 0.95, color: k % 6 === 0 ? 0x8a4a32 : 0xb79a78, top: 0xd9bf95 }),
  bank: 0x8a705c,
  gate: 0xa8281e,
  glow: 0xffb13a,
  water: { y: -1.7, color: 0x3a2a5c, shine: 0xffb27a },
  shape: (l) => lerp(-6, l.base - 0.4 + noise(l.x, l.z, 60) * 2.4, smoothstep(24, 74, l.bridge)),
  paint: (h, _s, _x, _z, j) => (h < -1 ? 0x5f4a44 : h < 0.4 ? mix(0x8a7560, 0x7d6b58, j) : mix(0x5e7a4a, 0x6f8a50, j)),
  build(site, detail) {
    const { rand, track } = site;
    // Two unbroken rows of houses, and roofs behind them.
    for (const side of [-1, 1]) {
      let s = 6;
      while (s < track.length - 10) {
        const w = 6 + rand() * 3.4;
        const i = site.index((s + w / 2) / track.length);
        const depth = 7 + rand() * 3;
        const d = track.hw + 2.6 + depth / 2;
        s += w + 0.25;
        const [x, , z] = site.beside(i, side * d);
        if (site.bridge(i) || site.clearance(x, z) < depth / 2 + 1.6) continue;
        // On the outside of a bend the plots fan out; on the inside they would overlap.
        if (side * track.k[i] > 0 === false && Math.abs(track.k[i]) > 0.004 && rand() < 0.42) continue;
        oldHouse(site, i, side, d, w, depth, rand() < 0.62 ? 2 : 1);
      }
    }
    site.scatter(detail > 0 ? 150 : 60, 20, 90, (x, y, z, { solid }) => {
      if (y < -0.6) return;
      if (rand() < 0.5) {
        const w = 7 + rand() * 4;
        const h = 3.4 + Math.floor(rand() * 2) * 3;
        solid.at(x, y - 1, z, rand() * 6).box(0, 0, 0, w, h + 1, 7, pick(WALLS, rand)).roof(0, h + 1, 0, w, 2, 7, 0x5a3a34, 0xb98a50);
      } else {
        tree(solid, x, y, z, 6 + rand() * 4, pick([0x5f8a48, 0x4f7a46, 0x7a8f45], rand), rand);
      }
    });
    site.along(24, (i) => {
      if (!site.bridge(i)) lanternString(site, i, 8.8, 8, 0.52);
    });
    // Covered bridge in the middle of the lake crossing.
    site.along(7, (i, k) => {
      const { solid, glow } = site.sector(i);
      const [x, y, z] = site.beside(i, 0);
      const yaw = site.yaw(i);
      const w = track.hw + 1.1;
      solid.at(x, y, z, yaw);
      for (const d of [-w, w]) solid.box(d, -1, 0, 0.62, 8.2, 0.62, 0x9a2e20, 0xb83a28);
      solid.box(0, 7.1, 0, 2 * w + 0.6, 0.5, 0.5, 0x7a2418, 0x9a2e20, true);
      for (const s of [-1, 1]) {
        const p: [V, V, V, V] = [[s * (w + 1.5), 6.8, -3.6], [s * (w + 1.5), 6.8, 3.6], [0, 10.6, 3.6], [0, 10.6, -3.6]];
        if (s > 0) solid.quad(p[0], p[1], p[2], p[3], 0x5a3a34, 0x7a4c42);
        else solid.quad(p[1], p[0], p[3], p[2], 0x5a3a34, 0x7a4c42);
        const q = p.map(([a, b, c]): V => [a, b - 0.12, c]);
        if (s > 0) solid.quad(q[1], q[0], q[3], q[2], 0x3a2622, 0x4a302a);
        else solid.quad(q[0], q[1], q[2], q[3], 0x3a2622, 0x4a302a);
      }
      for (const d of [-w * 0.55, 0, w * 0.55]) {
        const at = site.beside(i, d, 7.1);
        lantern(glow, solid, at, 0.38, LANTERNS[k % LANTERNS.length]);
        site.flare([at[0], at[1] - 0.4, at[2]], 4, 0x8a4a1c);
      }
    }, 0.478, 0.54);
    // Boats and floating candles on the lake.
    for (let n = 0; n < 90; n++) {
      const i = site.index(0.455 + rand() * 0.105);
      const d = (rand() < 0.5 ? -1 : 1) * (track.hw + 5 + rand() * 46);
      const [x, , z] = site.beside(i, d);
      if (site.ground(x, z) > -2.4 || site.clearance(x, z) < 4) continue;
      const { solid, glow } = site.sector(i);
      if (n % 9 === 0) {
        boat(solid, x, -1.7, z, rand() * 6, 0.9, 0x7a4a2c, null);
        lantern(glow, solid, [x, 1.4, z], 0.4, pick(LANTERNS, rand));
        site.flare([x, 0.9, z], 5, 0xa04a1c);
      } else {
        const c = pick([0xffc04a, 0xff8aa0, 0xfff0a0], rand);
        glow.at(x, -1.62, z).lathe(0, 0, 0, [[0.2, 0, tone(c, 0.8)], [0.42, 0.22, c], [0, 0.5, 0xfff4d0]], 6);
        site.flare([x, -1.2, z], 2.6, tone(c, 0.4));
      }
    }
    backdrop(site, 26, 96, 0x6a3a72, 0xc06a72);
  },
};

// --- Vịnh Đá Vôi ---------------------------------------------------------------------------------------------------------

const bien: Theme = {
  bridges: [[0.585, 0.88]],
  sky: { top: 0x1c78d0, middle: 0x6fc4f0, low: 0xe4f7f7, disc: { color: 0xfffbe0, size: 0.05 } },
  fog: { color: 0xd3eff2, near: 130, far: 640 },
  light: { sky: 0xf0f8ff, ground: 0xc4cbb0, ambient: 0.76, sun: 0xfff3d6, strength: 0.72, from: [0.55, 0.75, 0.35] },
  road: { base: 0x767c84, line: 0xffffff, edge: 0xffffff },
  wall: (k, _side, bend) =>
    Math.abs(bend) > 0.006
      ? { height: 1, color: k % 2 ? 0xe8402c : 0xf6f4ee, top: k % 2 ? 0xf0604a : 0xffffff }
      : { height: 0.9, color: 0xe9eef0, top: 0x3aa6d8 },
  bank: 0xc9c2ae,
  gate: 0x0f7fae,
  glow: 0xffd02e,
  water: { y: 0, color: 0x0fa3b1, shine: 0xc9fff4 },
  shape(l) {
    const near = l.bridge / (l.bridge + l.away + 1);
    if (l.inside < 0) return lerp(l.road - 1, -8, smoothstep(8, 42, l.away));
    const hill = l.base + noise(l.x, l.z, 75) * 20 - 5;
    return lerp(-8, hill, smoothstep(0.38, 0.6, near));
  },
  paint: (h, steep, _x, _z, j) =>
    h < 2.1 ? mix(0xf0dfae, 0xe6d19a, j) : steep > 0.75 ? mix(0x9aa08c, 0x8b9684, j) : mix(0x86c25a, 0x72b250, j),
  build(site, detail) {
    const { rand, track } = site;
    site.along(15, (i, k) => {
      if (site.bridge(i)) return;
      for (const side of [-1, 1]) {
        if (rand() < 0.2) continue;
        const [x, , z] = site.beside(i, side * (track.hw + 5 + rand() * 4));
        if (site.clearance(x, z) < 4.6) continue; // the crown is as wide
        const y = site.ground(x, z);
        if (y < 0.6) continue;
        palm(site.sector(i).solid, x, y, z, 7 + rand() * 4, pick([0x4fae4a, 0x63b84a, 0x3f9d50], rand), rand);
      }
      if (k % 3 === 0) lamp(site, i, k % 2 ? 1 : -1, 7.2, 0xf0f4f5, 0xfff8e0, 0);
    });
    site.scatter(detail > 0 ? 260 : 90, 5, 110, (x, y, z, { solid }) => {
      if (y < 0.5) return;
      if (y < 2.2) {
        if (rand() < 0.4) return;
        // Beach umbrellas.
        const c = pick([0xf25a4a, 0xffc93c, 0x2fb6c9, 0xffffff], rand);
        solid.at(x, y - 0.2, z, rand() * 6).box(0, 0, 0, 0.1, 2.4, 0.1, 0xf4f4f0);
        solid.lathe(0, 2, 0, [[1.7, 0, c], [0.9, 0.42, tone(c, 1.2)], [0, 0.62, 0xffffff]], 8);
        solid.box(1.2, 0.2, 0.4, 0.7, 0.24, 1.8, 0xf7f0e0);
      } else if (rand() < 0.5) {
        tree(solid, x, y, z, 5 + rand() * 5, pick([0x4f9f4a, 0x62ad48, 0x3f8f50], rand), rand);
      } else {
        bush(solid, x, y, z, 0.9 + rand() * 1.4, pick([0x57a84c, 0x7ab74e, 0xe86aa0], rand), rand);
      }
    });
    // Islands: some close enough to drive under, more on the horizon.
    const [cx, cz] = [track.x.reduce((a, b) => a + b) / track.n, track.z.reduce((a, b) => a + b) / track.n];
    const far = new Kit();
    let placed = 0;
    for (let n = 0; n < 900 && placed < 46; n++) {
      const a = rand() * 6.283;
      const r = 130 + rand() ** 0.7 * 440;
      const [x, z] = [cx + Math.sin(a) * r, cz + Math.cos(a) * r];
      const size = 9 + rand() * 20;
      if (site.clearance(x, z) < size * 1.25 + 9 || site.ground(x, z) > -5) continue;
      karst(far, x, -1, z, size, size * (1.3 + rand() * 1.9), rand);
      if (rand() < 0.5) karst(far, x + size * 0.95, -1, z + size * 0.4, size * 0.55, size * (0.8 + rand()), rand);
      placed++;
    }
    site.add(fixed(flat(far)));
    for (let n = 0, boats = 0; n < 300 && boats < 16; n++) {
      const i = Math.floor(rand() * track.n);
      const [x, , z] = site.beside(i, (rand() < 0.5 ? -1 : 1) * (track.hw + 26 + rand() * 110));
      if (site.clearance(x, z) < 22 || site.ground(x, z) > -5) continue;
      boat(site.sector(i).solid, x, 0, z, rand() * 6, 1.5 + rand(), 0x7c5334, pick([0xb8492c, 0xd9762c, 0xc9a24a], rand));
      boats++;
    }
    // Cable-stayed bridge.
    for (const at of [0.665, 0.805]) {
      const i = site.index(at);
      const { solid } = site.sector(i);
      const [x, y, z] = site.beside(i, 0);
      const w = track.hw + 1.6;
      solid.at(x, y, z, site.yaw(i));
      for (const s of [-1, 1]) solid.box(s * w, -y - 6, 0, 1.7, y + 38, 2.4, 0xf3f5f2, 0xffffff);
      solid.box(0, 8.4, 0, 2 * w, 1.5, 1.6, 0xf3f5f2, 0xffffff, true).box(0, 28, 0, 2 * w, 1.5, 1.6, 0xf3f5f2, 0xffffff, true);
      for (let c = 1; c <= 8; c++) {
        for (const way of [-1, 1]) {
          const j = (i + way * Math.round((c * 9) / track.ds) + track.n) % track.n;
          for (const s of [-1, 1]) {
            const top = site.beside(i, s * w, 31 - c * 1.4);
            const foot = site.beside(j, s * (track.hw + 0.4), 1);
            const e = 0.09;
            const g = site.sector(j).solid.raw();
            g.quad([foot[0] - e, foot[1], foot[2] - e], [foot[0] + e, foot[1], foot[2] + e], [top[0] + e, top[1], top[2] + e], [top[0] - e, top[1], top[2] - e], 0xe8f0f2);
            g.quad([foot[0] + e, foot[1], foot[2] + e], [foot[0] - e, foot[1], foot[2] - e], [top[0] - e, top[1], top[2] - e], [top[0] + e, top[1], top[2] + e], 0xe8f0f2);
          }
        }
      }
    }
    clouds(site, 16, 0xffffff, 95, 34);
  },
};

// --- Đồi Cát Bay -----------------------------------------------------------------------------------------------------------

const cat: Theme = {
  bridges: [],
  sky: { top: 0x5a3f9a, middle: 0xf2705a, low: 0xffd27a, disc: { color: 0xfff0b8, size: 0.11, at: [0.7, 0.2, 0.5] } },
  fog: { color: 0xffb673, near: 100, far: 560 },
  light: { sky: 0xffd9c0, ground: 0xb0603c, ambient: 0.56, sun: 0xffcf8a, strength: 0.86, from: [0.75, 0.42, 0.5] },
  road: { base: 0x86695c, line: 0xffe08a, edge: 0xffe9b8 },
  wall: (k) => ({ height: 0.95, color: k % 2 ? 0xf0f0ea : 0xe04a2c, top: k % 2 ? 0xffffff : 0xf26a44 }),
  bank: 0xd08a52,
  gate: 0x23457a,
  glow: 0x35e0ff,
  shape(l) {
    const dune = noise(l.x, l.z, 120) * 30 + Math.abs(noise(l.x + 500, l.z, 52) - 0.5) * 22 - 17;
    return l.base + dune * smoothstep(0, 70, l.away);
  },
  paint: (_h, steep, x, z, j) => mix(mix(0xf6b765, 0xe99a4e, j * 0.7), 0xc9683a, Math.min(1, steep * 1.15) * 0.8 + (noise(x, z, 30) - 0.5) * 0.24),
  build(site, detail) {
    const { rand, track } = site;
    site.scatter(detail > 0 ? 240 : 90, 3.5, 120, (x, y, z, { solid }) => {
      const r = rand();
      if (r < 0.34) {
        // Cactus.
        const h = 2.2 + rand() * 2.6;
        const c = pick([0x3f8a56, 0x4c9a5a, 0x2f7a58], rand);
        solid.at(x, y - 0.4, z, rand() * 6);
        solid.lathe(0, 0, 0, [[0.36, 0, tone(c, 0.7)], [0.42, h * 0.5, c], [0.36, h * 0.92, tone(c, 1.1)], [0, h, tone(c, 1.2)]], 6);
        for (const s of [-1, 1]) {
          if (rand() < 0.35) continue;
          solid.box(s * 0.68, h * 0.38, 0, 0.9, 0.36, 0.36, c, undefined, true).box(s * 1.05, h * 0.38, 0, 0.36, h * 0.34, 0.36, c, tone(c, 1.15));
        }
      } else if (r < 0.62) {
        bush(solid, x, y, z, 0.6 + rand() * 0.9, pick([0xa8a04a, 0x8f9a48, 0xc09a4a], rand), rand);
      } else if (r < 0.8) {
        solid.at(x, y - 0.6, z).lathe(0, 0, 0, [[1.4 + rand() * 2, 0, 0x9a5a3c], [1 + rand(), 1.2 + rand() * 1.6, 0xc98252], [0, 2 + rand() * 2, 0xe0a068]], 6, { by: 0.2, random: rand });
      } else if (r < 0.88) {
        // Round basket boat, upside down in the sand.
        solid.at(x, y - 0.1, z, rand() * 6).lathe(0, 0, 0, [[1.5, 0, 0x5a3a2a], [1.4, 0.5, 0x8a5a38], [0.7, 0.95, 0xa8744a], [0, 1.05, 0xb8845a]], 10);
      }
    });
    // Flags where the road throws the car into the air.
    for (const at of [0.168, 0.392, 0.585]) {
      for (const off of [-14, -7, 0]) {
        const i = site.index(at + off / track.length);
        for (const side of [-1, 1]) {
          const [x, y, z] = site.beside(i, side * (track.hw + 1.4));
          const c = pick([0xffd02e, 0xff4f3c, 0x2fd0e0, 0xffffff], rand);
          const { solid } = site.sector(i);
          solid.at(x, y, z, site.yaw(i)).box(0, -1, 0, 0.14, 7.4, 0.14, 0xf4f0e4);
          solid.quad([0, 4.2, 0.08], [0, 4.2, -1.9], [0, 6.2, -1.5], [0, 6.2, 0.08], c, tone(c, 1.2));
          solid.quad([0, 4.2, -1.9], [0, 4.2, 0.08], [0, 6.2, 0.08], [0, 6.2, -1.5], c, tone(c, 1.2));
        }
      }
    }
    // Wind farm on the ridges; one rotor mesh per mill.
    let mills = 0;
    for (let n = 0; n < 400 && mills < (detail > 0 ? 9 : 5); n++) {
      const i = Math.floor(rand() * track.n);
      const [x, , z] = site.beside(i, (rand() < 0.5 ? -1 : 1) * (track.hw + 34 + rand() * 90));
      if (site.clearance(x, z) < 30) continue;
      const y = site.ground(x, z);
      const h = 34 + rand() * 12;
      site.sector(i).solid.at(x, y - 2, z).lathe(0, 0, 0, [[1.3, 0, 0xe9e2d6], [0.6, h + 2, 0xffffff]], 7).box(0, h + 1.2, 0, 1.5, 1.5, 3.4, 0xf4efe6);
      const rotor = new Kit().at(0, 0, 0, Math.PI);
      for (let b = 0; b < 3; b++) {
        const a = (b / 3) * 6.283;
        const p = (r: number, w: number): V => [Math.sin(a) * r + Math.cos(a) * w, Math.cos(a) * r - Math.sin(a) * w, 0];
        rotor.quad(p(0.6, -0.5), p(0.6, 0.5), p(17, 0.12), p(17, -0.12), 0xffffff);
      }
      rotor.lathe(0, 0, 0, [[0.8, -0.4, 0xffffff], [0, 0.5, 0xffffff]], 6);
      const mesh = flat(rotor);
      mesh.position.set(x, y + h + 2, z + 1.9);
      site.add(mesh);
      const speed = 0.7 + rand() * 0.5;
      site.moving.push((t) => void (mesh.rotation.z = t * speed + mills));
      mills++;
    }
    const balloons = new Group();
    for (let n = 0; n < 8; n++) {
      const a = (n / 8) * 6.283 + rand() * 0.5;
      const r = 90 + rand() * 230;
      const [c1, c2] = pick([[0xff4f3c, 0xffd02e], [0x2f8fe0, 0xffffff], [0xffa02e, 0x8a3fb0], [0x2fc0a0, 0xffe04a]] as const, rand);
      const k = new Kit().at(0, 0, 0);
      const s = 6 + rand() * 4;
      const rings = [[0.16, 0, c1], [0.62, 0.42, c2], [0.96, 0.95, c1], [1, 1.35, c2], [0.78, 1.8, c1], [0.36, 2.08, c2], [0, 2.14, c1]] as const;
      k.lathe(0, 0, 0, rings.map(([q, h, c]) => [q * s, h * s, c] as const), 12);
      k.box(0, -s * 0.5, 0, 1.7, 1.4, 1.7, 0x8a5a38, 0x6a4028, true);
      const mesh = flat(k);
      const y = 48 + rand() * 44;
      mesh.position.set(Math.sin(a) * r + track.x[0], y, Math.cos(a) * r + track.z[Math.floor(track.n / 2)] * 0.5);
      balloons.add(mesh);
      site.moving.push((t) => void (mesh.position.y = y + Math.sin(t * 0.3 + n) * 3));
    }
    site.add(balloons);
    backdrop(site, 20, 74, 0xd97a5a, 0xffb673);
  },
};

// --- Đèo Mây Trắng -----------------------------------------------------------------------------------------------------------

const TERRACE = 2.6;

const nui: Theme = {
  bridges: [],
  sky: { top: 0x4f9fd8, middle: 0xb5dcec, low: 0xf6fbf4, disc: { color: 0xffffff, size: 0.05 } },
  fog: { color: 0xe6f2ec, near: 80, far: 520 },
  light: { sky: 0xf2faff, ground: 0xa8b890, ambient: 0.76, sun: 0xfff2d0, strength: 0.66, from: [-0.5, 0.7, 0.5] },
  road: { base: 0x5f656a, line: 0xffd84a, edge: 0xf6f6f0 },
  wall: (k, _side, bend) =>
    Math.abs(bend) > 0.012
      ? { height: 1.05, color: k % 2 ? 0xe03a2a : 0xf8f6f0, top: k % 2 ? 0xf05a44 : 0xffffff }
      : { height: 0.85, color: 0xb9c2c4, top: 0xe8eef0 },
  bank: 0x8f7a5c,
  gate: 0x2c6a48,
  glow: 0xff7a2a,
  shape(l) {
    const rise = l.base + (noise(l.x, l.z, 95) - 0.34) * 62 * smoothstep(8, 150, l.away);
    const step = Math.floor(rise / TERRACE);
    return (step + smoothstep(0.55, 1, rise / TERRACE - step)) * TERRACE;
  },
  paint(h, steep, x, z, j) {
    if (steep > 1.5) return mix(0x7d8a5a, 0x8c8f66, j);
    const rice = pick3(Math.floor(h / TERRACE) + Math.floor(noise(x, z, 70) * 3));
    return steep > 0.34 ? tone(rice, 0.7) : tone(rice, 0.96 + j * 0.1);
  },
  build(site, detail) {
    const { rand, track } = site;
    site.scatter(detail > 0 ? 420 : 150, 4, 130, (x, y, z, { solid }) => {
      if (rand() < 0.72) pine(solid, x, y, z, 6 + rand() * 7, pick([0x2f7a4c, 0x3a8a52, 0x276a48], rand), rand);
      else bush(solid, x, y, z, 0.8 + rand() * 1.2, pick([0x7fae3f, 0x9aba4a, 0xe88aa8], rand), rand);
    });
    // Stilt houses with steep thatched roofs.
    site.scatter(detail > 0 ? 46 : 20, 9, 60, (x, y, z, { solid, glow }) => {
      solid.at(x, y, z, rand() * 6);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) solid.box(sx * 2.6, -3, sz * 1.9, 0.3, 5, 0.3, 0x5a4030);
      solid.box(0, 1.9, 0, 6.2, 2.3, 4.6, 0x9a6a42, undefined, true).roof(0, 4.2, 0, 6.4, 3.4, 5, 0xb08a52, 0x8a6238, 0.9);
      solid.box(0, 1.9, 2.8, 6.2, 0.2, 1.2, 0x7a5236, undefined, true);
      glow.at(x, y, z, 0);
    });
    // Milestones along the drop, painted red on top.
    site.along(9, (i, k) => {
      if (Math.abs(track.k[i]) > 0.012) return;
      const [x, y, z] = site.beside(i, (k % 2 ? 1 : -1) * (track.hw + 1.5));
      site.sector(i).solid.at(x, y - 1, z, site.yaw(i)).box(0, 0, 0, 0.5, 2, 0.5, 0xf6f4ee).box(0, 2, 0, 0.5, 0.42, 0.5, 0xd8392a);
    });
    // Arrows on the outside of the hairpins.
    site.along(7, (i) => {
      const bend = track.k[i];
      if (Math.abs(bend) < 0.028) return;
      const side = Math.sign(bend); // outside of a left bend is the right
      const [x, y, z] = site.beside(i, side * (track.hw + 1.3), 1.5);
      const { solid } = site.sector(i);
      const yaw = facing(site, i, side);
      solid.at(x, y, z, yaw).box(0, -2.4, -0.1, 0.16, 2.4, 0.16, 0x8a9094).box(0, 0, 0, 2.2, 1.5, 0.12, 0xd8392a, undefined, true);
      const s = side; // points the way the road goes, seen from the car
      const q = (dx: number): void => {
        const a: V[] = [[(dx - 0.25) * s, 0.15, 0.08], [(dx + 0.2) * s, 0.15, 0.08], [(dx + 0.6) * s, 0.75, 0.08], [(dx + 0.15) * s, 0.75, 0.08]];
        const b: V[] = [[(dx + 0.15) * s, 0.75, 0.08], [(dx + 0.6) * s, 0.75, 0.08], [(dx + 0.2) * s, 1.35, 0.08], [(dx - 0.25) * s, 1.35, 0.08]];
        for (const c of [a, b]) {
          if (s < 0) solid.quad(c[0], c[1], c[2], c[3], 0xffffff);
          else solid.quad(c[1], c[0], c[3], c[2], 0xffffff);
        }
      };
      q(-0.6);
      q(0.15);
    });
    backdrop(site, 60, 190, 0x9fc4c4, 0xe6f2ec, 560);
    backdrop(site, 100, 280, 0xc0dce0, 0xeef6f2, 700);
    clouds(site, 20, 0xffffff, 60, 26, 170, 480);
  },
};

const pick3 = (n: number): number => [0xa8c84a, 0xd6c94e, 0x86b84a][((n % 3) + 3) % 3];

// --- Đô Thị Neon ---------------------------------------------------------------------------------------------------------------

const NEON = [0xff3d8a, 0x2ee6ff, 0xb14dff, 0xffd23f, 0x3dff9a, 0xff7a2e] as const;

function tower(site: Site, i: number, x: number, z: number, yaw: number, w: number, d: number, h: number): void {
  const { solid, glow } = site.sector(i);
  const { windows } = site;
  const y = site.ground(x, z) - 1;
  const tint = pick([0xffd9a0, 0x9fd8ff, 0xffb0d8, 0xc8b0ff, 0xfff0c8], site.rand);
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const at = (lx: number, ly: number, lz: number): V => [x - lx * cos + lz * sin, y + ly, z + lx * sin + lz * cos];
  const u0 = Math.floor(site.rand() * 8) / 8;
  const v = Math.max(1, Math.round(h / 3.4)) / 8;
  const faces: [V, V, number][] = [
    [[w / 2, 0, d / 2], [-w / 2, 0, d / 2], w], [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], w],
    [[w / 2, 0, -d / 2], [w / 2, 0, d / 2], d], [[-w / 2, 0, d / 2], [-w / 2, 0, -d / 2], d],
  ];
  for (const [a, b, span] of faces) {
    const u = Math.max(1, Math.round(span / 3)) / 8;
    windows.quad(at(a[0], 0, a[2]), at(b[0], 0, b[2]), at(b[0], h, b[2]), at(a[0], h, a[2]), [u0, 0, u0 + u, v], tint);
  }
  solid.at(x, y, z, yaw).quad([w / 2, h, d / 2], [-w / 2, h, d / 2], [-w / 2, h, -d / 2], [w / 2, h, -d / 2], 0x1a1c3a);
  const c = pick(NEON, site.rand);
  glow.at(x, y, z, yaw);
  if (site.rand() < 0.6) glow.box(0, h - 0.5, 0, w + 0.2, 0.5, d + 0.2, c, c, true);
  if (site.rand() < 0.3) {
    solid.box(0, h, 0, 0.4, 9, 0.4, 0x3a3c60);
    site.flare(at(0, h + 9, 0), 7, 0xff2a3a);
  }
}

const neon: Theme = {
  night: true,
  bridges: [[0.226, 0.394], [0.506, 0.706]],
  sky: { top: 0x070920, middle: 0x2a1760, low: 0xb0348c, stars: true, disc: { color: 0xf4eaff, size: 0.05, at: [-0.4, 0.62, 0.6] } },
  fog: { color: 0x4a1f6e, near: 70, far: 470 },
  light: { sky: 0x9a8cff, ground: 0x402a70, ambient: 0.6, sun: 0xc0b0ff, strength: 0.42, from: [-0.4, 0.8, 0.5] },
  road: { base: 0x272a40, line: 0xffe04a, edge: 0x2ee6ff, neon: true },
  wall: (k, side) => ({ height: 1, color: 0x2c2f56, top: 0x4a4e86, light: side > 0 ? (k % 12 < 10 ? 0x2ee6ff : 0x173a55) : k % 12 < 10 ? 0xff3d8a : 0x551f3a }),
  bank: 0x34375e,
  gate: 0x5a1fb0,
  glow: 0x3dff9a,
  shape: () => -0.6,
  paint: (_h, _s, x, z, j) => ((Math.floor(x / 24) + Math.floor(z / 24)) % 2 ? mix(0x1f2144, 0x24264c, j) : mix(0x282a54, 0x2c2e5c, j)),
  build(site, detail) {
    const { rand, track } = site;
    // A canyon of towers: tall ones behind, shops in front.
    for (const side of [-1, 1]) {
      site.along(17, (i) => {
        const w = 12 + rand() * 4;
        const d = 12 + rand() * 6;
        const off = track.hw + 6 + d / 2 + rand() * 5;
        const [x, , z] = site.beside(i, side * off);
        if (site.clearance(x, z) < d * 0.62 + 2) return;
        tower(site, i, x, z, facing(site, i, side), w, d, 16 + rand() ** 1.7 * 58);
      });
    }
    site.scatter(detail > 0 ? 130 : 60, 34, 150, (x, _y, z, _s, i) => {
      if (site.clearance(x, z) > 16) tower(site, i, x, z, site.yaw(i), 14 + rand() * 9, 14 + rand() * 9, 30 + rand() * 80);
    });
    // Upright signs over the pavement.
    site.along(21, (i, k) => {
      const side = k % 2 ? 1 : -1;
      const [x, y, z] = site.beside(i, side * (track.hw + 3.4), 3.4 + rand() * 2.4);
      if (site.clearance(x, z) < 2.2) return;
      const c = pick(NEON, rand);
      const yaw = site.yaw(i) + Math.PI; // faces oncoming cars
      const [w, h] = [4.2, 2];
      const { solid, glow } = site.sector(i);
      const foot = site.ground(x, z);
      solid.at(x, foot, z, yaw).box(0, 0, -0.1, 0.24, y - foot, 0.24, 0x3a3c60);
      glow.at(x, y, z, yaw).box(0, -0.12, -0.05, w + 0.3, 0.12, 0.3, c, c, true).box(0, h, -0.05, w + 0.3, 0.12, 0.3, c, c, true);
      site.sign(i, [x, y, z], yaw, w, h, 0x14152c, c, Math.floor(rand() * SIGNS.length));
      site.flare([x, y + h / 2, z], 11, tone(c, 0.22));
      site.pool(i, side * (track.hw - 1), 7, tone(c, 0.35));
    });
    // Rings of light over the long straights.
    for (const at of [0.03, 0.115, 0.148, 0.545, 0.6, 0.655, 0.76]) {
      const i = site.index(at);
      const c = NEON[Math.floor(at * 97) % NEON.length];
      const { glow } = site.sector(i);
      const [x, y, z] = site.beside(i, 0);
      glow.at(x, y, z, site.yaw(i));
      const w = track.hw + 1.4;
      const p: [number, number][] = [[-w, 0], [-w, 6.4], [-w * 0.6, 9.4], [w * 0.6, 9.4], [w, 6.4], [w, 0]];
      for (let s = 0; s + 1 < p.length; s++) {
        const [[ax, ay], [bx, by]] = [p[s], p[s + 1]];
        const len = Math.hypot(bx - ax, by - ay);
        const [nx, ny] = [(-(by - ay) / len) * 0.22, ((bx - ax) / len) * 0.22];
        for (const f of [-1, 1]) {
          const q: V[] = [[ax + nx, ay + ny, 0.2 * f], [bx + nx, by + ny, 0.2 * f], [bx - nx, by - ny, 0.2 * f], [ax - nx, ay - ny, 0.2 * f]];
          if (f > 0) glow.quad(q[0], q[1], q[2], q[3], c);
          else glow.quad(q[1], q[0], q[3], q[2], c);
        }
        glow.quad([ax - nx, ay - ny, 0.2], [ax - nx, ay - ny, -0.2], [bx - nx, by - ny, -0.2], [bx - nx, by - ny, 0.2], tone(c, 0.7));
        glow.quad([ax - nx, ay - ny, -0.2], [ax - nx, ay - ny, 0.2], [bx - nx, by - ny, 0.2], [bx - nx, by - ny, -0.2], tone(c, 0.7));
      }
      for (const s of [-1, 1]) site.flare(site.beside(i, s * w * 0.6, 9.4), 9, tone(c, 0.35));
      site.pool(i, 0, track.hw, tone(c, 0.4));
    }
    site.along(30, (i, k) => lamp(site, i, k % 2 ? 1 : -1, 7.4, 0x4a4c78, 0xffe9c0, 6));
    backdrop(site, 30, 120, 0x3a1c66, 0x5a2478, 600);
  },
};

export const THEMES: Record<ThemeId, Theme> = { den, bien, cat, nui, neon };
