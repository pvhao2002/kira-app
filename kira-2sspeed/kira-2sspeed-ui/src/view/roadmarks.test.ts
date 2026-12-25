import { describe, expect, it } from 'vitest';
import { MAPS, trackOf } from '../sim/maps';
import { buildTrack, locate, sample, type MapDef, type Spot, type Track } from '../sim/track';
import type { Cells, StreetHead } from '../art/load';
import { bendsOf, lanesOn, layMarks, paintOf, roadMarks, underfoot, type Mark } from './roadmarks';

const PAINT = new Set(['bar', 'arrow', 'arrowLeft', 'arrowBoth', 'slow', 'moto', 'car', 'fifty']);
const straight: MapDef = {
  id: 'thu', city: 'sg', name: 'Thử', note: '', level: 1, laps: 1, open: true,
  path: '700 L90@40 600', widths: [[0, 26]], heights: [[0, 0], [0.4, 0], [0.5, 8]], pads: [[0.2, 0]],
};
const corners = (m: Mark): [number, number][] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const [x, y] = [(a * Math.abs(m.w)) / 2, (b * m.l) / 2];
    return [m.s + y * Math.cos(m.turn) + x * Math.sin(m.turn), m.d + x * Math.cos(m.turn) - y * Math.sin(m.turn)];
  });
/** Metres from `s` back to the start line, the short way round a lap. */
const fromStart = (t: Track, s: number): number => (t.open ? s - t.start : s > t.length / 2 ? s - t.length : s);

describe.each([...MAPS, straight].map((m) => [m.id, m] as const))('what lies on the road of %s', (id, map) => {
  const t = id === 'thu' ? buildTrack(map) : trackOf(MAPS.indexOf(map));
  const marks = roadMarks(t, map, 7);

  it('stays between the kerbs', () => {
    for (const m of marks) {
      for (const [s, d] of corners(m)) {
        const i = sample(t, Math.round(s / t.ds));
        expect(Math.abs(d), `${m.cell} at ${m.s.toFixed(0)} m, ${m.d.toFixed(1)} m`).toBeLessThan(t.hw[i] + 0.45);
        if (t.open) expect(s >= 0 && s <= t.length, `${m.cell} at ${s.toFixed(0)} m`).toBe(true);
      }
    }
  });

  it('is the same on every machine', () => {
    expect(roadMarks(t, map, 7)).toEqual(marks);
    expect(roadMarks(t, map, 8)).not.toEqual(marks);
  });

  it('leaves the start grid and the boost pads free of paint', () => {
    for (const m of marks.filter((q) => PAINT.has(q.cell))) {
      const off = fromStart(t, m.s);
      expect(off < -14 || off > 12, `${m.cell} ${off.toFixed(0)} m from the start line`).toBe(true);
      for (const p of t.pads) expect(Math.abs(m.s - p.s) > p.hl + 1 || Math.abs(m.d - p.d) > p.hw, `${m.cell} on a pad`).toBe(true);
    }
  });

  it('has a stop line before every crossing and arrows that point where the road goes', () => {
    const stripes = marks.filter((m) => m.cell === 'bar' && Math.abs(Math.sin(m.turn)) < 0.1);
    expect(stripes.length).toBeGreaterThan(20);
    const stops = marks.filter((m) => m.cell === 'bar' && Math.abs(Math.sin(m.turn)) > 0.9);
    for (const at of new Set(stripes.map((m) => m.s))) {
      const before = stops.some((m) => m.s < at - 1.7 && m.s > at - 6 && m.d > 0);
      expect(before, `a crossing at ${at.toFixed(0)} m`).toBe(true);
    }
    const bends = bendsOf(t);
    let turning = 0;
    for (const m of marks.filter((q) => q.cell === 'arrowLeft')) {
      const ours = Math.cos(m.turn) > 0;
      // The next bend in the direction the arrow is for.
      const gap = (b: { from: number; to: number }): number => (((ours ? b.from - m.s : m.s - b.to) % t.length) + t.length) % t.length;
      const next = bends.reduce((a, b) => (gap(b) < gap(a) ? b : a));
      if (gap(next) > 70) continue;
      turning++;
      const left = ours ? next.turn > 0 : next.turn < 0;
      expect(m.w > 0, `an arrow at ${m.s.toFixed(0)} m`).toBe(left);
    }
    expect(turning).toBeGreaterThan(0);
  });

  it('is enough to look used and little enough to draw', () => {
    const perKm = marks.length / (t.length / 1000);
    expect(perKm).toBeGreaterThan(300);
    expect(perKm).toBeLessThan(1600);
    for (const cell of ['cover', 'hatch', 'grate', 'patch', 'trench', 'seal', 'oil', 'skid', 'sand']) expect(marks.some((m) => m.cell === cell), cell).toBe(true);
  });
});

describe('lines and lanes', () => {
  it('knows how each stretch is painted', () => {
    const map: MapDef = { ...straight, lines: [[0, 'bare'], [0.3, 'one'], [0.8, 'two']] };
    expect([0, 0.29, 0.31, 0.9].map((f) => paintOf(map, f))).toEqual(['bare', 'bare', 'one', 'two']);
    expect(paintOf(straight, 0.5)).toBe('two');
  });

  it('puts lanes on both sides of a yellow line, and side by side where all go one way', () => {
    expect(lanesOn('two', 10)).toEqual([-7.5, -2.5, 2.5, 7.5]);
    expect(lanesOn('two', 6)).toEqual([-3, 3]);
    const one = lanesOn('one', 11);
    expect(one).toHaveLength(6);
    expect(one[0]).toBeCloseTo(-one[5]);
  });

  it('draws nothing but wear on a bare road', () => {
    const bare = roadMarks(buildTrack(straight), { ...straight, lines: [[0, 'bare']] }, 7);
    expect(bare.filter((m) => m.cell !== 'bar' && PAINT.has(m.cell))).toEqual([]);
  });
});

describe('the mesh of the marks', () => {
  const cells: Cells = { cover: [0.25, 0.5, 0.5, 0.75, 1, 1], trench: [0, 0, 0.1, 1, 1, 5], well: [0.5, 0, 0.75, 0.25, 1.3, 1.3] };
  const t = buildTrack(straight);
  const spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };
  const lerpY = (s: number): number => {
    const i = Math.floor(s / t.ds);
    return t.y[i] + (t.y[i + 1] - t.y[i]) * (s / t.ds - i);
  };

  it('hugs road and pavement, up slopes and round bends', () => {
    const marks: Mark[] = [];
    for (let s = 20; s < t.length - 20; s += 7) marks.push({ cell: 'trench', s, d: -4, w: 1.1, l: 6, turn: 0, tint: 0xffffff, strength: 1 }, { cell: 'well', s, d: 15.2, w: 1.3, l: 1.3, turn: 0, tint: 0xffffff, strength: 1 });
    const g = layMarks(t, marks, cells);
    const p = g.getAttribute('position');
    const r = g.getAttribute('road');
    for (let v = 0; v < p.count; v++) {
      spot.i = sample(t, Math.round(r.getX(v) / t.ds));
      locate(t, p.getX(v), p.getZ(v), spot.i, spot);
      expect(spot.s).toBeCloseTo(r.getX(v), 0);
      expect(Math.abs(spot.d - r.getY(v))).toBeLessThan(0.15);
      const above = p.getY(v) - spot.y - (r.getY(v) > 13 ? 0.15 : 0);
      expect(above).toBeGreaterThan(0.004);
      expect(above).toBeLessThan(0.03);
    }
  });

  it('climbs the kerb where it lies across it', () => {
    const g = layMarks(t, [{ cell: 'cover', s: 100, d: 13.6, w: 0.8, l: 3, turn: 1.2, tint: 0xffffff, strength: 1 }], cells);
    const [p, r] = [g.getAttribute('position'), g.getAttribute('road')];
    const seen = { low: 0, high: 0 };
    for (let v = 0; v < p.count; v++) {
      const d = r.getY(v);
      const ground = lerpY(r.getX(v));
      const up = p.getY(v) - ground > 0.1;
      if (Math.abs(d - 13.42) > 0.02) expect(up, `${d.toFixed(2)} m`).toBe(d > 13.42);
      seen[up ? 'high' : 'low']++;
    }
    expect(seen.low).toBeGreaterThan(3);
    expect(seen.high).toBeGreaterThan(3);
  });

  it('shows each cell whole, a mirrored one the other way round, seen from above', () => {
    const one = (w: number): { u: number[]; v: number[]; up: number } => {
      const g = layMarks(t, [{ cell: 'cover', s: 100, d: 0, w, l: 1.2, turn: 0, tint: 0xffffff, strength: 1 }], cells);
      const [uv, p, q] = [g.getAttribute('uv'), g.getAttribute('position'), g.getIndex()!];
      const [a, b, c] = [0, 1, 2].map((k) => [p.getX(q.getX(k)), p.getZ(q.getX(k))]);
      return { u: Array.from({ length: uv.count }, (_, i) => uv.getX(i)), v: Array.from({ length: uv.count }, (_, i) => uv.getY(i)), up: (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) };
    };
    for (const w of [1.2, -1.2]) {
      const { u, v, up } = one(w);
      expect([Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)]).toEqual([0.25, 0.5, 0.5, 0.75]);
      expect(up, 'faces the sky').toBeGreaterThan(0);
    }
    expect(one(1.2).u[0]).not.toBe(one(-1.2).u[0]);
  });
});

describe('what lies under people and trees', () => {
  // A straight road towards +z: right is -x. The sun stands low on the right.
  const t = buildTrack({ ...straight, path: '700 L1@3000 300' });
  const at = (s: number, d: number): [number, number, number] => {
    const i = Math.round(s / t.ds);
    return [t.x[i] - t.tz[i] * d, t.y[i], t.z[i] + t.tx[i] * d];
  };
  const el = 0.5;
  const head = {
    pave: 7, props: [], light: { sun: [-Math.cos(el), Math.sin(el), 0] },
    cards: [[3, ...at(100, 14.5), 0, 1, 2, 100], [-1, ...at(140, 13.2), 0, 2, 1, 140], [5, ...at(200, -15), 0, 1, 2, 200]],
    trees: [['me', 0, ...at(120, 14.8), 0, 1, 0, 120, 0], ['cau', 0, ...at(300, -14.8), 0, 1, 0, 300, 0], ['bui', 0, ...at(310, 16), 0, 1, 0, 310, 0], ['sau', 0, ...at(320, 40), 0, 1, 0, 320, 1]],
    sides: { left: [[0, 0.5, 'lake'], [0.5, 1, 'houses']], right: [[0, 1, 'houses']] },
  } as unknown as StreetHead;
  const marks = underfoot(t, head, { propLight: Uint8Array.from([255, 255, 0, 200, 0, 200]) }, 3);
  const of = (cell: string): Mark[] => marks.filter((m) => m.cell === cell);

  it('gives everybody a soft shadow where they stand, and one that falls away from the sun where it shines', () => {
    expect(of('blob').map((m) => [Math.round(m.s), Math.round(m.d * 2) / 2])).toEqual([[100, 14.5], [200, -15]]);
    const [fallen, ...more] = of('shade');
    expect(more).toEqual([]);
    expect(fallen.d).toBeLessThan(14.5);
    expect(fallen.d - 14.5).toBeCloseTo(-fallen.l / 2, 0);
    // Its head end is the far one.
    expect(fallen.d - (fallen.l / 2) * Math.sin(fallen.turn)).toBeLessThan(fallen.d);
  });

  it('opens the pavement for every tree that stands on it, and only there', () => {
    expect(of('well').map((m) => Math.round(m.s))).toEqual([120, 300]);
    for (const m of of('well')) expect(Math.abs(Math.abs(m.d) - 14.8)).toBeLessThan(0.05);
  });

  it('keeps covers on the pavement in front of houses', () => {
    expect(of('lid').length).toBeGreaterThan(10);
    for (const m of of('lid')) {
      const hw = t.hw[Math.round(m.s / t.ds)];
      expect(Math.abs(m.d) - 0.4).toBeGreaterThan(hw + 0.64);
      expect(Math.abs(m.d) + 0.4).toBeLessThan(hw + head.pave);
      if (m.d < 0) expect(m.s / t.length).toBeGreaterThan(0.5);
    }
  });
});
