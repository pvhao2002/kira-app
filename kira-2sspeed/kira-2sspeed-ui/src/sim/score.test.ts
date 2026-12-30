import { describe, expect, it } from 'vitest';
import { Car, noInput } from './car';
import { Driver } from './driver.testkit';
import { MAPS, trackOf } from './maps';
import { BANK, CHAIN, Score } from './score';

const DT = 1 / 120;
const slide = { drifting: true, speed: 30, slip: 0.6, forward: 1 };
const plain = { drifting: false, speed: 30, slip: 0, forward: 1 };
const run = (score: Score, seconds: number, how = slide): number => {
  let banked = 0;
  for (let t = 0; t < seconds - 1e-9; t += DT) banked += score.step(DT, how);
  return banked;
};

describe('drift points', () => {
  it('are metres times slip, and nothing for a straight line', () => {
    const score = new Score();
    run(score, 1);
    expect(score.chain).toBeCloseTo(10 * 30 * Math.sin(0.6), 0);
    expect(score.total).toBe(0);
    const straight = new Score();
    run(straight, 5, plain);
    expect(straight.chain + straight.total).toBe(0);
  });

  it('are the same to the left and to the right, and more for more slip', () => {
    const [a, b, c] = [0.6, -0.6, 0.9].map((slip) => {
      const score = new Score();
      run(score, 1, { ...slide, slip });
      return score.chain;
    });
    expect(a).toBeCloseTo(b);
    expect(c).toBeGreaterThan(a);
  });

  it('count only for the way ahead', () => {
    const score = new Score();
    run(score, 1, { ...slide, forward: -0.5 });
    expect(score.chain).toBe(0);
    run(score, 1, { ...slide, speed: -5 });
    expect(score.chain).toBe(0);
  });

  it('are banked when nothing follows for two seconds', () => {
    const score = new Score();
    run(score, 1);
    const { chain } = score;
    expect(run(score, BANK - 0.1, plain)).toBe(0);
    expect(run(score, 0.2, plain)).toBeCloseTo(chain);
    expect(score.total).toBeCloseTo(chain);
    expect(score.chain).toBe(0);
    expect(score.times).toBe(1);
  });

  it('count more and more in a chain, five times at most', () => {
    const score = new Score();
    for (let n = 1; n <= 7; n++) {
      run(score, 1);
      expect(score.times).toBe(Math.min(n, CHAIN));
      run(score, 1, plain);
    }
  });

  it('do not count more for flicking to and fro', () => {
    const score = new Score();
    for (let n = 0; n < 10; n++) {
      run(score, 0.2);
      run(score, 0.1, plain);
    }
    expect(score.times).toBe(1);
  });

  it('are lost at a wall when they have not been banked', () => {
    const score = new Score();
    run(score, 1);
    run(score, 3, plain);
    const { total } = score;
    run(score, 1);
    expect(score.hit()).toBeGreaterThan(0);
    expect(score.hit()).toBe(0);
    expect(score.total).toBe(total);
    run(score, 3, plain);
    expect(score.total).toBe(total);
  });

  it('are banked at the finish', () => {
    const score = new Score();
    run(score, 1);
    const { chain } = score;
    expect(score.finish()).toBeCloseTo(chain);
    expect(score.total).toBeCloseTo(chain);
  });

  it('can be made on every street', () => {
    for (const map of [0, 3, 8]) {
      const track = trackOf(map);
      const car = new Car(track, { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 });
      car.place(-5, 0);
      const driver = new Driver(track, true);
      const score = new Score();
      for (let t = 0; t < 200 && car.progress < 1; t += DT) {
        car.step(DT, driver.drive(DT, car) ?? noInput(), t * 1000);
        score.step(DT, { drifting: car.drifting, speed: car.speed, slip: car.slip, forward: 1 });
      }
      score.finish();
      expect(score.total, MAPS[map].id).toBeGreaterThan(150);
    }
  });
});
