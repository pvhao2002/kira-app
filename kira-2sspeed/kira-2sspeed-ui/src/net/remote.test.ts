import { describe, expect, it } from 'vitest';
import { MAPS } from '../sim/maps';
import { wrapAngle } from '../sim/math';
import { buildTrack } from '../sim/track';
import type { CarState } from './frames';
import { RemoteCar } from './remote';

/** A wide flat field, so only the network matters. */
const track = buildTrack({ ...MAPS[0], id: 'thu', heights: [[0, 0]], pads: [], widths: [[0, 400]], path: '* L90@300 * L90@300 900 L90@300 900 L90@300' });

/** Steady circle: 40 m/s on a 30 m radius is a hard drift. */
const truth = (ms: number): CarState => {
  const a = (ms / 1000) * (40 / 30);
  return {
    slot: 1, flags: 1, steer: 1, raceMs: ms, progress: 0.2,
    x: 30 * Math.sin(a), y: 0, z: 200 + 30 * Math.cos(a),
    vx: 40 * Math.cos(a), vz: -40 * Math.sin(a), yaw: wrapAngle(a + Math.PI / 2),
  };
};

describe('a remote car', () => {
  it('is drawn where it is now, not where it was', () => {
    const car = new RemoteCar(track);
    const inFlight: { at: number; state: CarState }[] = [];
    let worst = 0;
    let jump = 0;
    let last: { x: number; z: number } | null = null;
    for (let ms = 0; ms < 6000; ms += 1000 / 60) {
      if (Math.floor(ms / 50) !== Math.floor((ms - 1000 / 60) / 50)) {
        // 20 Hz, 100 ms on the way, give or take 15 ms
        inFlight.push({ at: ms + 100 + 15 * Math.sin(ms), state: truth(ms) });
      }
      while (inFlight.length && inFlight[0].at <= ms) car.receive(inFlight.shift()!.state, ms);
      car.step(1 / 60, ms);
      const real = truth(ms);
      if (ms > 500) {
        worst = Math.max(worst, Math.hypot(car.x - real.x, car.z - real.z));
        if (last) jump = Math.max(jump, Math.hypot(car.x - last.x, car.z - last.z));
      }
      last = { x: car.x, z: car.z };
    }
    expect(worst).toBeLessThan(0.6);
    expect(jump).toBeLessThan((40 / 60) * 1.4); // never visibly skips
  });

  it('stops guessing after 300 ms of silence', () => {
    const car = new RemoteCar(track);
    car.receive(truth(0), 0);
    car.receive(truth(50), 60);
    for (let ms = 60; ms < 2000; ms += 1000 / 60) car.step(1 / 60, ms);
    const at = { x: car.x, z: car.z };
    for (let ms = 2000; ms < 3000; ms += 1000 / 60) car.step(1 / 60, ms);
    expect(Math.hypot(car.x - at.x, car.z - at.z)).toBeLessThan(0.01);
    expect(car.speed).toBeLessThan(1);
    expect(Math.hypot(car.x - truth(50).x, car.z - truth(50).z)).toBeLessThan(14);
  });

  it('ignores a state that is older than the one it has', () => {
    const car = new RemoteCar(track);
    car.receive(truth(1000), 1100);
    car.receive(truth(900), 1110);
    car.step(1 / 60, 1100);
    expect(Math.hypot(car.x - truth(1100).x, car.z - truth(1100).z)).toBeLessThan(1);
  });

  it('jumps over a long gap instead of gliding through the scenery', () => {
    const car = new RemoteCar(track);
    car.receive(truth(0), 0);
    car.step(1 / 60, 10);
    const far = { ...truth(5000), x: 90, z: 500 };
    car.receive(far, 5000);
    car.step(1 / 60, 5000);
    expect(Math.hypot(car.x - 90, car.z - 500)).toBeLessThan(2);
  });

  it('knows how far around it is, also across the line', () => {
    const car = new RemoteCar(track);
    const near = track.length - 10;
    const i = Math.floor(near / track.ds);
    car.receive({
      ...truth(0), progress: near / track.length, x: track.x[i], z: track.z[i], vx: track.tx[i] * 40, vz: track.tz[i] * 40,
    }, 0);
    car.step(1 / 60, 300); // 12 m further: over the line
    expect(car.progress).toBeGreaterThan(1);
    expect(car.progress).toBeLessThan(1.01);
  });

  it('knows it on a road with two ends, too, also behind the start and beyond the finish', () => {
    const way = buildTrack({ ...MAPS[0], id: 'thu', open: true, pads: [], widths: [[0, 24]], path: '400 L60@80 500 R60@80 600' });
    for (const progress of [-5 / way.span, 0.4, 1 + 60 / way.span]) {
      const car = new RemoteCar(way);
      const at = way.start + progress * way.span;
      const i = Math.round(at / way.ds);
      car.receive({ ...truth(0), progress, x: way.x[i], z: way.z[i], vx: way.tx[i] * 40, vz: way.tz[i] * 40 }, 0);
      car.step(1 / 60, 100);
      expect(car.progress).toBeCloseTo((i * way.ds + 4 - way.start) / way.span, 2);
    }
  });
});
