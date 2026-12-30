import { describe, expect, it } from 'vitest';
import { MAPS, trackOf } from './maps';
import { Pickups, rows } from './pickups';

describe('things on the road', () => {
  it('lie in rows on the road of every street, not at the start', () => {
    MAPS.forEach((map, m) => {
      const t = trackOf(m);
      const all = rows(t, 160, 3, 2.4, 7);
      expect(all.length, map.id).toBeGreaterThanOrEqual(12);
      for (const { s, d } of all) {
        const i = Math.round(s / t.ds) % t.n;
        expect(Math.abs(d), map.id).toBeLessThan(t.hw[i] - 1);
        expect(s).toBeGreaterThan(t.start + 60);
        expect(s).toBeLessThan(t.start + t.span - 30);
      }
    });
  });

  it('are taken by driving over them, once until they are back', () => {
    const t = trackOf(0);
    const p = new Pickups(t, [{ s: 100, d: 0 }, { s: 100, d: 5 }], 3000);
    const [x, y, z] = p.at.slice(0, 3);
    expect(p.take(x + 4, y, z, 1000)).toBe(-1);
    expect(p.take(x + 1, y + 6, z, 1000)).toBe(-1);
    expect(p.take(x + 1, y, z, 1000)).toBe(0);
    expect(p.take(x, y, z, 1010)).toBe(-1);
    expect(p.there(0, 1010)).toBe(false);
    expect(p.there(1, 1010)).toBe(true);
    expect(p.take(x, y, z, 4001)).toBe(0);
  });
});
