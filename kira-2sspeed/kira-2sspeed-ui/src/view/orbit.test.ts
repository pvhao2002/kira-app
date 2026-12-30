import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { trackOf } from '../sim/maps';
import { locate, type Spot } from '../sim/track';
import { Orbit } from './orbit';

const track = trackOf(1);
const at = { x: track.x[100], y: track.y[100], z: track.z[100], yaw: 0.4, i: 100 };
const PAVE = 5;
const make = (): Orbit => new Orbit(track, (i) => track.hw[i] + PAVE, at);
const look = (o: Orbit): PerspectiveCamera => {
  const c = new PerspectiveCamera(60, 16 / 9);
  o.apply(c);
  return c;
};
const far = (c: PerspectiveCamera): number => Math.hypot(c.position.x - at.x, c.position.y - at.y, c.position.z - at.z);

describe('walking round with a camera', () => {
  it('begins in front of the vehicle', () => {
    const c = look(make());
    expect((c.position.x - at.x) * Math.sin(at.yaw) + (c.position.z - at.z) * Math.cos(at.yaw)).toBeGreaterThan(1);
  });

  it('goes round by dragging, and all the way', () => {
    const o = make();
    const a = look(o).position.clone();
    o.drag(200, 0);
    expect(look(o).position.distanceTo(a)).toBeGreaterThan(0.5);
    for (let i = 0; i < 100; i++) o.drag(173, 0);
    expect(Number.isFinite(look(o).position.x)).toBe(true);
  });

  it('comes closer and moves away, within reason', () => {
    const o = make();
    o.zoom(0.001);
    const near = far(look(o));
    o.zoom(1000);
    const away = far(look(o));
    expect(near).toBeGreaterThan(1.5);
    expect(away).toBeGreaterThan(near + 1);
    expect(away).toBeLessThan(20);
  });

  it('never goes under the road or into a house', () => {
    const o = make();
    const spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };
    o.zoom(1000);
    for (const dy of [-4000, 4000]) {
      o.drag(0, dy);
      for (let k = 0; k < 60; k++) {
        o.drag(31, 0);
        const { x, y, z } = look(o).position;
        locate(track, x, z, 100, spot);
        expect(Math.abs(spot.d)).toBeLessThanOrEqual(track.hw[spot.i] + PAVE);
        expect(y).toBeGreaterThan(spot.y + 0.25);
      }
    }
  });
});
