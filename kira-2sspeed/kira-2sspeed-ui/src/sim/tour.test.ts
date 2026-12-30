import { describe, expect, it } from 'vitest';
import { MAPS, trackOf } from './maps';
import { PLACES } from './places';
import { ahead } from './tour';

describe('the next place on a stroll', () => {
  it('is the nearest one along the road', () => {
    const [a, b] = PLACES[1];
    expect(ahead(1, a.s + 1)).toEqual({ name: b.name, metres: b.s - a.s - 1 });
  });

  it('is there until it is reached', () => {
    expect(ahead(1, PLACES[1][1].s - 0.5)?.name).toBe(PLACES[1][1].name);
  });

  it('is the first one again after the last on a loop, and none on an open road', () => {
    const open = MAPS.findIndex((m) => m.open);
    const last = (map: number): number => Math.max(...PLACES[map].map((p) => p.s)) + 1;
    expect(ahead(1, last(1))?.name).toBe(PLACES[1][0].name);
    expect(ahead(1, last(1))!.metres).toBeLessThan(trackOf(1).length);
    expect(ahead(open, last(open))).toBeNull();
  });
});
