import { beforeEach, describe, expect, it } from 'vitest';
import { BONUS, Rush } from './rush';
import { trackOf } from './maps';
import { STREAM, Traffic, type Body } from './traffic';

const track = trackOf(13);
const traffic = new Traffic(13, track);
const bus = traffic.kind.indexOf(STREAM.findIndex((k) => k.name === 'bus'));
const b: Body = { x: 0, y: 0, z: 0, yaw: 0, slope: 0, s: 0, d: 0, speed: 0 };
/** Nobody but that bus on the road. */
const alone = {
  track, count: 1, kind: Uint8Array.of(traffic.kind[bus]),
  along: (_: number, ms: number) => traffic.along(bus, ms),
  at: (_: number, ms: number, out: Body) => traffic.at(bus, ms, out),
};
/** The own vehicle, as wide as a car, driving past that bus with `gap` metres between them. */
const me = { x: 0, y: 0, z: 0, yaw: 0, speed: 40, dir: 0, s: 0, axle: 1.45, radius: 1 };

let rush: Rush;
let done: { gap: number; points: number }[];
beforeEach(() => {
  rush = new Rush(alone);
  done = [];
});

/** Drives by at 20 m/s more than the bus does, `gap` metres beside it; tells whether it crashed. */
function pass(gap: number, from = 10_000, faster = 20, lane = -1): boolean {
  for (let t = 0; t < 2000; t += 10) {
    const ms = from + t;
    traffic.at(bus, ms, b);
    const along = -20 + (t / 1000) * faster;
    const side = lane * (STREAM[traffic.kind[bus]].wide + me.radius + gap);
    me.yaw = me.dir = b.yaw;
    me.x = b.x + Math.sin(b.yaw) * along - Math.cos(b.yaw) * side;
    me.z = b.z + Math.cos(b.yaw) * along + Math.sin(b.yaw) * side;
    me.y = b.y;
    me.s = b.s + along;
    me.speed = b.speed + faster;
    const what = rush.step(0.01, ms, me);
    if (what === 'crash') return true;
    if (what === 'near') done.push({ gap: rush.gap, points: rush.gained });
  }
  return false;
}

describe('Rush', () => {
  it('gives points for a narrow gap, more for a faster one', () => {
    expect(pass(0.5)).toBe(false);
    expect(done).toHaveLength(1);
    expect(done[0].gap).toBeCloseTo(0.5, 0);
    expect(done[0].points).toBeCloseTo(60, -1);
    expect(rush.total).toBe(done[0].points);
  });

  it('gives nothing for a wide one, and nothing for creeping by', () => {
    pass(1.6);
    expect(done).toHaveLength(0);
    pass(0.5, 10_000, 6);
    expect(rush.total).toBe(0);
  });

  it('is over with a crash; the points stay', () => {
    pass(0.4);
    const { total } = rush;
    expect(total).toBeGreaterThan(0);
    expect(pass(-0.4)).toBe(true);
    expect(rush.total).toBe(total);
  });

  it('counts up a chain, five times at most, and forgets it after a while or at a wall', () => {
    for (let k = 1; k <= 7; k++) {
      pass(0.5);
      expect(rush.times).toBe(Math.min(5, k));
    }
    expect(done[2].points).toBeCloseTo(done[0].points * 3, -1);
    rush.wall();
    expect(rush.times).toBe(1);
    pass(0.5);
    pass(0.5);
    expect(rush.times).toBe(2);
    for (let k = 0; k < 310; k++) rush.step(0.01, 10_000, { ...me, s: me.s + 400 });
    expect(rush.times).toBe(1);
  });

  it('gives something for getting there', () => {
    rush.home();
    expect(rush.total).toBe(BONUS);
  });
});
