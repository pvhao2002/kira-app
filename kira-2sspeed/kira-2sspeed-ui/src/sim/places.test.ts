import { describe, expect, it } from 'vitest';
import { MAPS, trackOf } from './maps';
import { distance, FAR, NEAR, PLACES, reachable, someTrip } from './places';
import { rng } from './math';

describe('places', () => {
  it('has three to eight on every map, each with a name of its own', () => {
    expect(PLACES).toHaveLength(MAPS.length);
    PLACES.forEach((list, map) => {
      expect(list.length, MAPS[map].id).toBeGreaterThanOrEqual(3);
      expect(list.length, MAPS[map].id).toBeLessThanOrEqual(8);
      expect(new Set(list.map((p) => p.name)).size).toBe(list.length);
      for (const { name } of list) expect(name.length, name).toBeLessThanOrEqual(26);
    });
  });

  it('lie on the driven part of the road, in the order they are passed', () => {
    PLACES.forEach((list, map) => {
      const t = trackOf(map);
      for (const { s, name } of list) {
        expect(s, name).toBeGreaterThanOrEqual(t.start);
        expect(s, name).toBeLessThanOrEqual(t.start + t.span);
      }
      expect(list.map((p) => p.s)).toEqual(list.map((p) => p.s).sort((a, b) => a - b));
    });
  });

  it('are where a vehicle can stand: no steep road, no boost pad', () => {
    PLACES.forEach((list, map) => {
      const t = trackOf(map);
      for (const { s, name } of list) {
        const i = Math.round(s / t.ds) % t.n;
        const slope = Math.abs(t.y[(i + 1) % t.n] - t.y[i]) / t.ds;
        expect(slope, `${MAPS[map].id}: ${name}`).toBeLessThan(0.11);
        for (const pad of t.pads) expect(Math.abs(pad.s - s), `${MAPS[map].id}: ${name}`).toBeGreaterThan(9);
      }
    });
  });
});

describe('distance', () => {
  it('goes the way the road goes: round a loop, and never back on an open road', () => {
    const loop = trackOf(0);
    expect(distance(loop, 100, 400)).toBeCloseTo(300);
    expect(distance(loop, 400, 100)).toBeCloseTo(loop.length - 300);
    const open = trackOf(MAPS.findIndex((m) => m.open));
    expect(distance(open, 100, 400)).toBeCloseTo(300);
    expect(distance(open, 400, 100)).toBe(Infinity);
  });
});

describe('trips', () => {
  it('has somewhere to go from at least two places of every map, not too near and not too far', () => {
    PLACES.forEach((list, map) => {
      const from = list.filter((_, i) => reachable(map, i).length > 0);
      expect(from.length, MAPS[map].id).toBeGreaterThanOrEqual(2);
      list.forEach((_, i) => {
        for (const j of reachable(map, i)) {
          const m = distance(trackOf(map), list[i].s, list[j].s);
          expect(m).toBeGreaterThanOrEqual(NEAR);
          expect(m).toBeLessThanOrEqual(FAR);
        }
      });
    });
  });

  it('are drawn among those', () => {
    const random = rng(4);
    MAPS.forEach((_, map) => {
      for (let n = 0; n < 40; n++) {
        const { from, to } = someTrip(map, random);
        expect(reachable(map, from)).toContain(to);
      }
    });
  });
});
