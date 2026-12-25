import { describe, expect, it } from 'vitest';
import { courseText, lapsOn, MAPS } from './maps';
import type { MapDef } from './track';

const loop: MapDef = { ...MAPS[0], id: 'vong', laps: 2 };
const long: MapDef = { ...MAPS[0], id: 'vong-dai', laps: 1 };
const way: MapDef = { ...MAPS[0], id: 'mot-chieu', laps: 1, open: true };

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
