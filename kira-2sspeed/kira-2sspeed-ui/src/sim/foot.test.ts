import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { KitHead, StreetHead } from '../art/load';
import { unpack, type Raw } from '../art/unpack';
import { Foot, RUN, WALK, type Want } from './foot';
import { MAPS, trackOf } from './maps';
import { BARRIER, Solid } from './solid';
import { buildTrack, type MapDef } from './track';

const def: MapDef = { ...MAPS[0], id: 'thu', open: true, path: '400', pads: [], widths: [[0, 20]], heights: [[0, 0], [1, 0]] };
const t = buildTrack(def);
const head = { pave: 7, lanes: [[1, 100, 110]] } as unknown as StreetHead;
const still: Want = { x: 0, z: 0, run: false, leap: false };
const go = (f: Foot, want: Partial<Want>, seconds: number): void => {
  for (let n = 0; n < seconds * 120; n++) f.step(1 / 120, { ...still, ...want });
};
/** Along the road and to the right of it, at sample 0. */
const [ax, az, rx, rz] = [t.tx[0], t.tz[0], -t.tz[0], t.tx[0]];
const box = (name: string, w: number, h: number, l: number, y = 0): Raw => {
  const p: number[] = [];
  for (const x of [-w, w]) for (const yy of [y, y + h]) for (const z of [-l, l]) p.push(x, yy, z);
  return { name, nv: 8, position: new Float32Array(p), normal: null, data: null, cols: 0, uv: null, lo: [-w, y, -l], hi: [w, y + h, l], index: new Uint16Array([0, 1, 3, 0, 3, 2, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 3, 7, 1, 7, 5]) };
};

describe('somebody on foot', () => {
  const foot = (blocks: (x: number, z: number) => boolean = () => false): Foot => new Foot(t, head, blocks);

  it('walks, runs and stops', () => {
    const f = foot();
    f.place(50, 12);
    go(f, { x: ax, z: az }, 2);
    expect(f.speed).toBeCloseTo(WALK, 1);
    expect(f.way).toBeCloseTo(f.s - 50, 1);
    go(f, { x: ax, z: az, run: true }, 1);
    expect(f.speed).toBeCloseTo(RUN, 1);
    go(f, {}, 0.5);
    expect(f.speed).toBeLessThan(0.05);
  });

  it('steps down the kerb onto the road, and leaps', () => {
    const f = foot();
    f.place(50, 12);
    expect(f.y).toBeCloseTo(0.15);
    go(f, { x: -rx, z: -rz }, 3);
    expect(f.d).toBeLessThan(10);
    expect(f.y).toBeCloseTo(0);
    f.step(1 / 120, { ...still, leap: true });
    let top = 0;
    for (let n = 0; n < 120; n++) {
      f.step(1 / 120, still);
      top = Math.max(top, f.y);
    }
    expect(top).toBeGreaterThan(0.35);
    expect(top).toBeLessThan(0.55);
    expect(f.y).toBe(f.floor);
  });

  it('slides along the houses, but may go some way into a side street', () => {
    const f = foot();
    f.place(50, 12);
    go(f, { x: (ax + rx) * Math.SQRT1_2, z: (az + rz) * Math.SQRT1_2 }, 8);
    expect(f.d).toBeGreaterThan(16);
    expect(f.d).toBeLessThan(17);
    expect(f.s).toBeGreaterThan(57);
    f.place(105, 15);
    go(f, { x: rx, z: rz, run: true }, 8);
    expect(f.d).toBeGreaterThan(24);
    expect(f.d).toBeLessThan(31);
  });

  it('never leaves an open road at its ends', () => {
    const f = foot();
    f.place(10, 0);
    go(f, { x: -ax, z: -az, run: true }, 8);
    expect(f.s).toBeGreaterThan(1);
  });

  it('walks round a trunk, not through it', () => {
    const at = { x: t.x[30] + rx * 12, z: t.z[30] + rz * 12 };
    const solid = new Solid({ kinds: ['pot', 'eave', 'mat'], fronts: [], trees: [], free: [], cards: [], props: [[0, at.x, 0, at.z, 0.4, 1, 0, 60, 0], [1, at.x + ax * 6, 0, at.z + az * 6, 0, 1, 0, 66, 0], [2, at.x + ax * 4, 0, at.z + az * 4, 0, 1, 0, 64, 0]] } as unknown as StreetHead,
      new Map(), new Map([['prop:pot', box('prop:pot', 0.3, 0.8, 0.3)], ['prop:eave', box('prop:eave', 2, 0.1, 2, 2.3)], ['prop:mat', box('prop:mat', 2, 0.05, 2)]]));
    expect(solid.blocks(at.x, at.z + 0.5)).toBe(true);
    expect(solid.blocks(at.x, at.z + 0.9)).toBe(false);
    const f = foot((x, z) => solid.blocks(x, z));
    f.place(56, 12.1);
    let near = Infinity;
    for (let n = 0; n < 1000; n++) {
      f.step(1 / 120, { ...still, x: ax, z: az });
      near = Math.min(near, Math.hypot(f.x - at.x, f.z - at.z));
    }
    expect(near).toBeGreaterThan(0.45);
    expect(f.s).toBeGreaterThan(64);
  });

  /** Something as wide as `w` to either side of 12 m right of the road, from 60 m on. */
  const thing = (w: number) => (x: number, z: number): boolean => {
    const [dx, dz] = [x - (t.x[30] + rx * 12), z - (t.z[30] + rz * 12)];
    return Math.abs(dx * rx + dz * rz) < w && Math.abs(dx * ax + dz * az) < 1;
  };

  it('goes round a trunk or a parked car it runs straight into, but not along a wall', () => {
    for (const w of [0.5, 1.2]) {
      const f = foot(thing(w));
      f.place(57, 12);
      go(f, { x: ax, z: az }, 9);
      expect(f.s, `${w} m`).toBeGreaterThan(64);
    }
    const f = foot(thing(4));
    f.place(57, 12);
    go(f, { x: ax, z: az }, 9);
    expect(f.s).toBeLessThan(60);
    expect(Math.abs(f.d - 12)).toBeLessThan(0.3);
  });

  it('begins where the way ahead is free', () => {
    const f = foot(thing(1.2));
    f.place(58, 12);
    expect(Math.abs(f.d - 12)).toBeGreaterThan(1.2);
    expect(Math.abs(f.d - 12)).toBeLessThan(2.5);
    const g = foot(() => false);
    g.place(58, 12);
    expect(g.d).toBeCloseTo(12, 1);
  });

  it('is not held up by a fence that is a barrier of the race', () => {
    const cards = [[BARRIER, 0, 0, 0, 0, 4, 0], [-2, 0, 0, 5, 0, 4, 0]];
    const solid = new Solid({ kinds: [], fronts: [], trees: [], free: [], props: [], cards } as unknown as StreetHead, new Map(), new Map());
    expect(solid.blocks(-2, 0.1)).toBe(false);
    expect(solid.blocks(-2, 5.1)).toBe(true);
    expect(solid.blocks(2, 5.1)).toBe(false);
  });
});

describe('every street on foot', () => {
  const dir = new URL('../art/streets/', import.meta.url).pathname;
  const open = <H>(name: string) => unpack<H>(new Uint8Array(gunzipSync(readFileSync(`${dir}${name}.bin`))));
  const kit = open<KitHead>('kit').meshes;
  it.each(MAPS.map((m, i) => [m.id, i] as const))('%s has room to walk on both sides', (id, map) => {
    const { head, meshes } = open<StreetHead>(id);
    const track = trackOf(map);
    const solid = new Solid(head, meshes, kit, (kind) => kind === 'barrier' || kind.startsWith('gate '));
    let [free, all] = [0, 0];
    for (let i = 5; i < track.n - 5; i += 3) {
      for (const side of [1, -1]) {
        all++;
        for (let d = track.hw[i] - 0.6; d < track.hw[i] + head.pave - 0.35; d += 0.3) {
          if (solid.blocks(track.x[i] - track.tz[i] * d * side, track.z[i] + track.tx[i] * d * side)) continue;
          free++;
          break;
        }
      }
    }
    expect(free / all).toBeGreaterThan(0.97);
    const middle = Array.from({ length: Math.floor(track.n / 3) }, (_, n) => solid.blocks(track.x[n * 3], track.z[n * 3])).filter(Boolean).length;
    expect(middle / (track.n / 3), 'nothing in the middle of the road').toBeLessThan(0.02);
  });
});
