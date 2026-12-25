import { describe, expect, it } from 'vitest';
import { MAPS } from '../sim/maps';
import { buildTrack } from '../sim/track';
import { Outline } from './minimap';

describe('the drawing of a road', () => {
  it('closes a loop and leaves a road with two ends open', () => {
    const loop = new Outline(buildTrack(MAPS[0]), 100, 8);
    const way = new Outline(buildTrack({ ...MAPS[0], id: 'thu', open: true, path: '300 L90@60 400 R45@100 500' }), 100, 8);
    expect(loop.d.endsWith('Z')).toBe(true);
    expect(way.d).not.toContain('Z');
    // Up the picture first, as it is driven, and to its very end.
    const points = [...way.d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(points[5][1]).toBeLessThan(points[0][1]);
    for (const [x, y] of points) for (const v of [x, y]) expect(v).toBeGreaterThanOrEqual(7.9), expect(v).toBeLessThanOrEqual(92.1);
  });
});
