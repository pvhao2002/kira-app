import { describe, expect, it } from 'vitest';
import { errandFee, legs, someErrand, type Errand } from './errands';
import { roadGates } from './gates';
import { MAPS, trackOf } from './maps';
import { rng } from './math';
import { FAR, NEAR, PLACES } from './places';

const many = (map: number, n = 300): Errand[] => {
  const random = rng(map + 5);
  return Array.from({ length: n }, () => someErrand(map, random));
};

describe('errands', () => {
  it('begin on the street one is on, and every street has some that lead to another one', () => {
    MAPS.forEach(({ id }, map) => {
      const all = many(map);
      expect(all.every((e) => e.way[0].map === map), id).toBe(true);
      expect(all.some((e) => e.way.length > 1), id).toBe(true);
    });
  });

  it('stay on the street about half of the time', () => {
    const far = many(0, 1000).filter((e) => e.way.length > 1).length / 1000;
    expect(far).toBeGreaterThan(0.4);
    expect(far).toBeLessThan(0.75);
  });

  it('can be driven: every gate leads on to the next street, and is ahead', () => {
    for (let map = 0; map < MAPS.length; map++) {
      for (const e of many(map, 120)) {
        let metres = 0;
        e.way.forEach((leg, i) => {
          expect(leg.metres).toBeGreaterThan(0);
          expect(Number.isFinite(leg.metres)).toBe(true);
          metres += leg.metres;
          const next = e.way[i + 1];
          if (!next) return expect(leg.gate).toBeNull();
          const gate = roadGates(leg.map).find((g) => g.place === leg.gate)!;
          expect(gate.to.map).toBe(next.map);
          expect(gate.by).not.toBe('plane');
        });
        expect(metres).toBeCloseTo(e.metres);
        expect(e.metres).toBeGreaterThanOrEqual(NEAR);
        expect(e.metres).toBeLessThanOrEqual(FAR * 1.5);
        expect(e.way.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it('pay something for every gate', () => {
    for (const e of many(0)) expect(errandFee(e, 2) > errandFee({ ...e, way: e.way.map((l) => ({ ...l, gate: null })) }, 2)).toBe(e.way.length > 1);
  });
});

describe('legs', () => {
  it('finds the shortest way over at most two gates', () => {
    const way = legs({ map: 0, place: 1 }, { map: 5, place: 1 });
    // Saigon to Hanoi is too far for a scooter.
    expect(way).toBeNull();
    const near = legs({ map: 0, place: 1 }, { map: 4, place: 0 })!;
    expect(near.map((l) => l.map)).toEqual([0, 4]);
    expect(near[1].metres).toBeLessThan(trackOf(4).length);
  });

  it('is one leg for two places of the same street', () => {
    expect(legs({ map: 0, place: 1 }, { map: 0, place: 3 })).toEqual([{ map: 0, metres: PLACES[0][3].s - PLACES[0][1].s, gate: null }]);
  });
});
