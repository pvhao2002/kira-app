import { describe, expect, it } from 'vitest';
import { courseText, lapsOn, MAPS, SHOWN, trackOf } from './maps';
import { crossingsOf, lanesOn, paintOf } from '../view/roadmarks';
import type { MapDef } from './track';

it('has the long roads where the service expects them', () => {
  // `Rooms.ONE_WAY` and `Rooms.LONG` know them by number.
  const which = (is: (m: MapDef) => boolean): number[] => [...MAPS.keys()].filter((i) => is(MAPS[i]));
  expect(which((m) => m.open === true)).toEqual([11, 12, 17, 18, 19]);
  expect(which((m) => m.laps === 1)).toEqual([10, 11, 12, 15, 16, 17, 18, 19, 20]);
  expect(which((m) => m.city === 'long')).toEqual([10, 11, 12, 16, 17, 18, 19, 20]);
  expect(MAPS).toHaveLength(21);
});

it('has the streets that came last at the end, where old rooms and saves do not look for them', () => {
  expect(MAPS.slice(13).map((m) => [m.id, m.city])).toEqual([
    ['thai-van-lung', 'sg'], ['tran-duy-hung', 'hn'], ['ho-tay', 'hn'],
    ['ha-giang', 'long'], ['chua-chan', 'long'], ['uit', 'long'], ['prenn', 'long'], ['lang-dai-hoc', 'long'],
  ]);
});

const loop: MapDef = { ...MAPS[0], id: 'vong', laps: 2 };
const long: MapDef = { ...MAPS[0], id: 'vong-dai', laps: 1 };
const way: MapDef = { ...MAPS[0], id: 'mot-chieu', laps: 1, open: true };

it('shows them one group after the other, whatever their number', () => {
  expect(SHOWN).toEqual([0, 1, 2, 3, 4, 13, 5, 6, 7, 8, 9, 14, 15, 10, 11, 12, 16, 17, 18, 19, 20]);
});

it('climbs where the real roads climb', () => {
  const heights = (map: number): number[] => MAPS[map].heights.map(([, y]) => y);
  // Prenn at two thirds of its length climbs two thirds of its 415 metres; Mã Pí Lèng and Lô Lô Chải lie far above the river at Hà Giang.
  expect(Math.max(...heights(19)) - heights(19)[0]).toBeGreaterThan(270);
  expect(Math.max(...heights(16))).toBeGreaterThan(100);
  expect(heights(17).at(-1)).toBeGreaterThan(25);
  // The university village lies on low hills round its lakes, and a car must not reach the water.
  expect(Math.max(...heights(20))).toBeGreaterThan(6);
  expect(Math.min(...heights(20))).toBeGreaterThan(0);
});

it('has no crossings on a pass, though it is painted for two ways', () => {
  expect(crossingsOf(trackOf(19), MAPS[19])).toEqual([]);
  expect(paintOf(MAPS[19], 0.5)).toBe('pass');
  expect(lanesOn('pass', 9.5)).toEqual(lanesOn('two', 9.5));
});

describe('the laps of a race', () => {
  it('are what the host chose, but a road with two ends is driven once', () => {
    expect([lapsOn(loop, 3), lapsOn(long, 3), lapsOn(way, 3)]).toEqual([3, 3, 1]);
  });

  it('are one for a long loop nobody asked for', () => {
    expect([lapsOn(loop, 2, true), lapsOn(long, 2, true), lapsOn(way, 2, true)]).toEqual([2, 1, 1]);
  });

  it('are told in words', () => {
    expect([courseText(loop, 2), courseText(way, 1)]).toEqual(['2 vòng', 'một chặng']);
  });
});
