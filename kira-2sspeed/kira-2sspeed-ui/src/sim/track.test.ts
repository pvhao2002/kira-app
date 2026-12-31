import { describe, expect, it } from 'vitest';
import { MAPS } from './maps';
import { buildTrack, LEAD, legsOf, locate, metres, progressAt, RUNOUT, sample, type MapDef, type Spot } from './track';

const deg = (rad: number) => (rad * 180) / Math.PI;
const spot = (): Spot => ({ i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 });

describe.each(MAPS.map((m) => [m.id, m] as const))('map %s', (_, def) => {
  const t = buildTrack(def);

  it(def.open ? 'leads across the city' : 'is a closed loop', () => {
    const last = t.n - 1;
    const gap = Math.hypot(t.x[0] - t.x[last], t.z[0] - t.z[last]);
    expect(t.open).toBe(def.open === true);
    if (t.open) {
      expect(gap).toBeGreaterThan(1000);
      return;
    }
    expect(gap).toBeLessThan(1.5 * t.ds);
    const turn = Math.acos(Math.min(1, t.tx[0] * t.tx[last] + t.tz[0] * t.tz[last]));
    expect(deg(turn)).toBeLessThan(3);
  });

  it('is a whole race long: in one lap, or in two or three', () => {
    // From the market to the bridge is as far as it is in the city; the other long ones are shorter than theirs.
    const [least, most] = def.laps === 1 ? [3200, 5600] : [1100, 2500];
    expect(t.length).toBeGreaterThan(least);
    expect(t.length).toBeLessThan(most);
  });

  it('has no corner tighter than the road can hold', () => {
    for (let i = 0; i < t.n; i++) {
      const radius = 1 / Math.max(1e-6, Math.abs(t.k[i]));
      expect(radius, `sample ${i}`).toBeGreaterThanOrEqual(t.hw[i] + 2);
    }
  });

  it('never runs through itself', () => {
    const apart = Math.ceil(60 / t.ds);
    const crossed: string[] = [];
    for (let i = 0; i < t.n; i += 2) {
      for (let j = i + apart; j < t.n; j += 2) {
        if (!t.open && t.n - (j - i) < apart) continue;
        const plan = Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]);
        if (plan < t.hw[i] + t.hw[j] + 3 && Math.abs(t.y[i] - t.y[j]) < 7) crossed.push(`samples ${i} and ${j}, ${plan.toFixed(1)} m apart`);
      }
    }
    expect(crossed).toEqual([]);
  });

  it('is wide where eight vehicles stand abreast', () => {
    for (let s = -20; s <= 40; s += t.ds) expect(t.hw[sample(t, Math.round((t.start + s) / t.ds))], `at ${s} m`).toBeGreaterThanOrEqual(10.2);
  });

  it('is never steeper than 20 %', () => {
    for (let i = 0; i < t.n; i++) {
      const j = sample(t, i + 1);
      expect(Math.abs(t.y[j] - t.y[i]) / t.ds, `sample ${i}`).toBeLessThanOrEqual(0.2);
    }
  });

  it('keeps its boost pads on the road', () => {
    expect(t.pads.length).toBeGreaterThan(0);
    for (const p of t.pads) {
      expect(p.s).toBeGreaterThanOrEqual(t.start);
      expect(p.s).toBeLessThan(t.start + t.span);
      expect(Math.abs(p.d) + p.hw).toBeLessThan(t.hw[Math.round(p.s / t.ds) % t.n]);
    }
  });

  it('locates points beside the centre line', () => {
    const out = spot();
    for (let i = 0; i < t.n; i += 7) {
      for (const d of [-6, 0, 6]) {
        locate(t, t.x[i] - t.tz[i] * d, t.z[i] + t.tx[i] * d, sample(t, i + 3), out);
        const ds = Math.abs(out.s - i * t.ds);
        expect(Math.min(ds, t.length - ds), `sample ${i}, side ${d}`).toBeLessThan(0.3);
        expect(out.d).toBeCloseTo(d, 0);
        expect(Math.abs(out.y - t.y[i])).toBeLessThan(0.3);
      }
    }
  });
});

describe('buildTrack', () => {
  const base: MapDef = { ...MAPS[0], id: 'thu', widths: [[0, 20]], path: '* L90@60 * L90@60 300 L90@60 300 L90@60' };

  it('refuses a path that cannot close', () => {
    expect(() => buildTrack({ ...base, path: '100 L90@60 100 L90@60 100 L90@60 100 L90@60' })).toThrow(/thu/);
    expect(() => buildTrack({ ...base, path: '* L90@60 300 L90@60 100 L90@60 * L90@60 400 L90@20' })).toThrow(/thu/);
  });

  it('refuses a free straight that comes out too short', () => {
    expect(() => buildTrack(base)).not.toThrow();
    expect(() => buildTrack({ ...base, path: '* L90@60 * L90@160 100 L90@60 100 L90@60' })).toThrow(/thu/);
  });
});

describe('a road with two ends', () => {
  const way: MapDef = {
    ...MAPS[0], id: 'thu', open: true, path: '300 L90@60 400 R45@100 500', pads: [[0.3, 0]],
    widths: [[0, 26], [0.5, 20], [1, 24]], heights: [[0, 0], [0.4, 0], [0.5, 8], [0.6, 8], [0.7, 1]],
  };
  const t = buildTrack(way);
  const last = t.n - 1;
  const whole = 300 + (Math.PI / 2) * 60 + 400 + (Math.PI / 4) * 100 + 500;

  it('runs from its first token to its last', () => {
    expect(t.open).toBe(true);
    expect(Math.abs(t.length / whole - 1)).toBeLessThan(0.01);
    expect(t.length).toBeCloseTo(last * t.ds, 3);
    expect([t.x[0], t.z[0]].map((v) => Math.round(v))).toEqual([0, 0]);
    // 90 left, 45 right: in the end it points 45 left of where it began.
    expect(deg(Math.atan2(t.tx[0], t.tz[0]))).toBeCloseTo(0, 1);
    expect(deg(Math.atan2(t.tx[last], t.tz[last]))).toBeCloseTo(45, 1);
    expect(Math.max(Math.abs(t.k[0]), Math.abs(t.k[last]))).toBeLessThan(1e-4);
  });

  it('has room behind its start and its finish', () => {
    expect(t.start).toBe(LEAD);
    expect(t.start + t.span + RUNOUT).toBeCloseTo(t.length, 3);
    expect(progressAt(t, t.start, 0)).toBe(0);
    expect(progressAt(t, t.start + t.span, 0)).toBe(1);
    expect(progressAt(t, 0, 0)).toBeLessThan(0);
  });

  it('keeps width and height at its ends to themselves', () => {
    expect(t.hw[0]).toBeCloseTo(13, 1);
    expect(t.hw[last]).toBeCloseTo(12, 1);
    expect(t.y[0]).toBeCloseTo(0, 2);
    expect(t.y[last]).toBeCloseTo(1, 2);
  });

  it('is held at its ends, where a loop goes round', () => {
    const loop = buildTrack(MAPS[0]);
    expect([sample(t, -3), sample(t, last + 5), sample(t, 7)]).toEqual([0, last, 7]);
    expect([sample(loop, -3), sample(loop, loop.n + 5)]).toEqual([loop.n - 3, 5]);
    expect([metres(t, -3), metres(t, t.length + 5)]).toEqual([0, t.length]);
    expect(metres(loop, -3)).toBeCloseTo(loop.length - 3, 6);
    expect([loop.open, loop.start, loop.span]).toEqual([false, 0, loop.length]);
    expect(progressAt(loop, 10, 0.98)).toBeCloseTo(1 + 10 / loop.length, 6);
  });

  it('says how far beyond an end a point is', () => {
    const out = spot();
    const at = (i: number, along: number, d: number): Spot => {
      locate(t, t.x[i] + t.tx[i] * along - t.tz[i] * d, t.z[i] + t.tz[i] * along + t.tx[i] * d, i, out);
      return out;
    };
    expect(at(0, -4, 3)).toMatchObject({ i: 0, s: 0 });
    expect(out.over).toBeCloseTo(-4, 1);
    expect(out.d).toBeCloseTo(3, 1);
    expect(at(last, 5, -2)).toMatchObject({ i: last, s: t.length });
    expect(out.over).toBeCloseTo(5, 1);
    expect(at(40, 0.5, 1).over).toBe(0);
    expect(out.s).toBeCloseTo(40 * t.ds + 0.5, 1);
  });

  it('tells where every piece of its path begins', () => {
    const legs = legsOf(way);
    const real = [0, 300, 300 + (Math.PI / 2) * 60, 700 + (Math.PI / 2) * 60, 700 + (Math.PI / 2) * 60 + (Math.PI / 4) * 100];
    expect(legs.length).toBe(5);
    legs.forEach((at, i) => expect(Math.abs(at - real[i]), `piece ${i}`).toBeLessThan(5));
    // Half way through the first bend the road points half way.
    const half = Math.round((legs[1] + legs[2]) / 2 / t.ds);
    expect(Math.abs(deg(Math.atan2(t.tx[half], t.tz[half])) - 45)).toBeLessThan(4);
    // On a loop the free straights are as long as they came out.
    const loop = buildTrack(MAPS[0]);
    const all = legsOf(MAPS[0]);
    expect(all.length).toBe(MAPS[0].path.split(' ').length);
    expect(all.every((at, i) => i === 0 || at > all[i - 1])).toBe(true);
    expect(all[all.length - 1]).toBeLessThan(loop.length);
  });

  it('refuses a free straight', () => {
    expect(() => buildTrack({ ...way, path: '300 L90@60 *' })).toThrow(/thu/);
  });
});
