import { describe, expect, it } from 'vitest';
import { CARS } from '../shop/catalog';
import { Car, noInput } from '../sim/car';
import { Driver } from '../sim/driver.testkit';
import { Ghost, Recorder } from './ghost';
import { trackOf } from '../sim/maps';
import { gridSpot } from '../sim/race';

const DT = 1 / 120;

/** Drives one lap and writes down where the vehicle was at every step. */
function lap(map: number) {
  const track = trackOf(map);
  const car = new Car(track, CARS[5].spec);
  const { s, d } = gridSpot(3);
  car.place(s, d);
  const driver = new Driver(track, true);
  const recorder = new Recorder();
  const seen: { ms: number; x: number; y: number; z: number; progress: number; drifting: boolean }[] = [];
  let ms = -500;
  while (car.progress < 1 && ms < 400_000) {
    ms += DT * 1000;
    car.step(DT, ms < 0 ? noInput() : driver.drive(DT, car), ms);
    recorder.note(car, ms);
    seen.push({ ms, x: car.x, y: car.y, z: car.z, progress: car.progress, drifting: car.drifting });
  }
  return { track, path: recorder.path(), seen, ms };
}

describe('a run that is driven again', () => {
  // The second one starts four kilometres away from where the coordinates begin and climbs.
  for (const map of [0, 19, 12]) {
    const { track, path, seen, ms } = lap(map);

    it(`goes where the vehicle went, map ${map}`, () => {
      const ghost = Ghost.of(track, path)!;
      let worst = 0;
      let before = -1;
      for (const p of seen) {
        ghost.step(p.ms);
        if (p.ms < 0 || p.ms > ms - 150) continue;
        worst = Math.max(worst, Math.hypot(ghost.x - p.x, ghost.z - p.z));
        expect(Math.abs(ghost.progress - p.progress)).toBeLessThan(0.002);
        expect(ghost.progress).toBeGreaterThan(before - 1e-3);
        before = ghost.progress;
      }
      expect(worst).toBeLessThan(0.6);
    });

    it(`knows when it was at some place, map ${map}`, () => {
      const ghost = Ghost.of(track, path)!;
      for (const p of seen) if (p.ms > 3000 && p.ms < ms - 150) expect(Math.abs(ghost.when(p.progress) - p.ms)).toBeLessThan(120);
      expect(ghost.when(5)).toBe(Infinity);
    });

    it(`is small, map ${map}`, () => {
      expect(path.length).toBeLessThan((ms / 100 + 3) * 10 + 12);
    });
  }

  it('drifts and stands still when the run did, and is over at its end', () => {
    const { track, path, seen, ms } = lap(0);
    const ghost = Ghost.of(track, path)!;
    let same = 0;
    for (const p of seen) {
      ghost.step(p.ms);
      if (ghost.drifting === p.drifting) same++;
    }
    expect(same / seen.length).toBeGreaterThan(0.93);
    ghost.step(-3000);
    expect(ghost.speed).toBe(0);
    expect(ghost.over).toBe(false);
    ghost.step(ms + 500);
    expect(ghost.over).toBe(true);
  });

  it('can be started again', () => {
    const { track, path } = lap(0);
    const ghost = Ghost.of(track, path)!;
    ghost.step(0);
    const { x, z, progress } = ghost;
    ghost.step(20_000);
    ghost.step(0);
    expect([ghost.x, ghost.z]).toEqual([x, z]);
    expect(ghost.progress).toBeCloseTo(progress, 6);
  });
});

describe('a path from outside', () => {
  const track = trackOf(0);
  it('is refused when it is broken or leaves the road', () => {
    expect(Ghost.of(track, new Uint8Array(0))).toBeNull();
    expect(Ghost.of(track, new Uint8Array(12))).toBeNull();
    expect(Ghost.of(track, new Uint8Array(12 + 10 * 20 + 3))).toBeNull();
    const far = new Uint8Array(12 + 10 * 20);
    new DataView(far.buffer).setInt32(0, 900_000_00, true);
    expect(Ghost.of(track, far)).toBeNull();
  });
});

describe('the recorder', () => {
  it('stops after ten minutes and says so', () => {
    const track = trackOf(0);
    const car = new Car(track, CARS[0].spec);
    const recorder = new Recorder();
    for (let ms = 0; ms <= 601_000; ms += 50) recorder.note(car, ms);
    expect(recorder.full).toBe(true);
    expect(recorder.path().length).toBeLessThanOrEqual(12 + 6000 * 10);
  });
});
