import { describe, expect, it } from 'vitest';
import { MAPS } from './maps';
import { buildTrack, locate, type MapDef, type Spot } from './track';

const deg = (rad: number) => (rad * 180) / Math.PI;
const spot = (): Spot => ({ i: 0, s: 0, d: 0, y: 0, slope: 0 });

describe.each(MAPS.map((m) => [m.id, m] as const))('map %s', (_, def) => {
  const t = buildTrack(def);

  it('is a closed loop of a sensible length', () => {
    const last = t.n - 1;
    expect(Math.hypot(t.x[0] - t.x[last], t.z[0] - t.z[last])).toBeLessThan(1.5 * t.ds);
    const turn = Math.acos(Math.min(1, t.tx[0] * t.tx[last] + t.tz[0] * t.tz[last]));
    expect(deg(turn)).toBeLessThan(3);
    expect(t.length).toBeGreaterThan(1100);
    expect(t.length).toBeLessThan(2500);
  });

  it('has no corner tighter than the road can hold', () => {
    for (let i = 0; i < t.n; i++) {
      const radius = 1 / Math.max(1e-6, Math.abs(t.k[i]));
      expect(radius, `sample ${i}`).toBeGreaterThanOrEqual(t.hw[i] + 2);
    }
  });

  it('never runs through itself', () => {
    const apart = Math.ceil(60 / t.ds);
    for (let i = 0; i < t.n; i += 2) {
      for (let j = i + apart; j < t.n; j += 2) {
        if (t.n - (j - i) < apart) continue;
        const plan = Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]);
        const clear = plan >= t.hw[i] + t.hw[j] + 3 || Math.abs(t.y[i] - t.y[j]) >= 7;
        expect(clear, `samples ${i} and ${j}, ${plan.toFixed(1)} m apart`).toBe(true);
      }
    }
  });

  it('is wide where eight vehicles stand abreast', () => {
    for (let s = -20; s <= 40; s += t.ds) expect(t.hw[(Math.round(s / t.ds) + t.n) % t.n], `at ${s} m`).toBeGreaterThanOrEqual(10.2);
  });

  it('is never steeper than 20 %', () => {
    for (let i = 0; i < t.n; i++) {
      const j = (i + 1) % t.n;
      expect(Math.abs(t.y[j] - t.y[i]) / t.ds, `sample ${i}`).toBeLessThanOrEqual(0.2);
    }
  });

  it('keeps its boost pads on the road', () => {
    expect(t.pads.length).toBeGreaterThan(0);
    for (const p of t.pads) {
      expect(p.s).toBeGreaterThanOrEqual(0);
      expect(p.s).toBeLessThan(t.length);
      expect(Math.abs(p.d) + p.hw).toBeLessThan(t.hw[Math.round(p.s / t.ds) % t.n]);
    }
  });

  it('locates points beside the centre line', () => {
    const out = spot();
    for (let i = 0; i < t.n; i += 7) {
      for (const d of [-6, 0, 6]) {
        locate(t, t.x[i] - t.tz[i] * d, t.z[i] + t.tx[i] * d, (i + 3) % t.n, out);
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
