import { describe, expect, it } from 'vitest';
import { trackOf } from './maps';
import { sample } from './track';
import { STREAM, Traffic, type Body } from './traffic';

const MAP = 1;
const body = (): Body => ({ x: 0, y: 0, z: 0, yaw: 0, slope: 0, s: 0, d: 0, speed: 0 });
const far = { x: 1e6, z: 1e6, s: 0, d: 99 };

describe('traffic one walks along', () => {
  it('is thinner and slower than the rush hour', () => {
    const [calm, rush] = [new Traffic(MAP, trackOf(MAP), true), new Traffic(MAP, trackOf(MAP))];
    expect(calm.count).toBeGreaterThan(10);
    expect(calm.count).toBeLessThan(rush.count * 0.8);
    expect(Math.max(...calm.speed.map(Math.abs))).toBeLessThan(Math.max(...rush.speed.map(Math.abs)) * 0.75);
  });

  it('waits for somebody on the road, and goes on when they have left', () => {
    const track = trackOf(MAP);
    const t = new Traffic(MAP, track, true);
    const b = t.at(3, 0, body());
    const ahead = Math.sign(t.speed[3]);
    const i = sample(track, Math.round((b.s + ahead * 16) / track.ds));
    const me = { x: track.x[i] - track.tz[i] * b.d, z: track.z[i] + track.tx[i] * b.d, s: i * track.ds, d: b.d };
    const dt = 1 / 60;
    let ms = 0;
    for (let n = 0; n < 60 * 8; n++) t.yield(dt, (ms += dt * 1000), me);
    const stood = t.at(3, ms, body());
    const { long } = STREAM[t.kind[3]];
    expect(Math.hypot(stood.x - me.x, stood.z - me.z)).toBeGreaterThan(long + 0.4);
    expect(t.at(3, ms, body()).speed).toBeLessThan(0.1);
    for (let n = 0; n < 60; n++) t.yield(dt, (ms += dt * 1000), me);
    expect(Math.abs(t.at(3, ms, body()).s - stood.s)).toBeLessThan(0.1);
    for (let n = 0; n < 60 * 6; n++) t.yield(dt, (ms += dt * 1000), far);
    expect(Math.abs(t.at(3, ms, body()).s - stood.s)).toBeGreaterThan(10);
  });

  it('nobody walks through what stands there', () => {
    const track = trackOf(MAP);
    const t = new Traffic(MAP, track, true);
    const b = t.at(0, 0, body());
    t.yield(0, 0, { x: b.x + 3, z: b.z, s: b.s, d: b.d + 3 });
    expect(t.blocks(b.x, b.z)).toBe(true);
    expect(t.blocks(b.x + 40, b.z)).toBe(false);
  });
});
