import { describe, expect, it } from 'vitest';
import { Loop, MAX_STEP } from './loop';
import { Car, noInput, type Input } from './sim/car';
import { MAPS } from './sim/maps';
import { buildTrack } from './sim/track';

function record(): { loop: Loop; steps: number[]; frames: number[] } {
  const steps: number[] = [];
  const frames: number[] = [];
  return { loop: new Loop((dt) => steps.push(dt), (dt) => frames.push(dt)), steps, frames };
}

const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0);

describe('game loop', () => {
  it('simulates exactly the time that has passed, in steps of at most 1/120 s', () => {
    for (const fps of [30, 50, 60, 75, 120, 144, 240]) {
      const { loop, steps, frames } = record();
      for (let i = 0; i <= fps * 2; i++) loop.frame(1000 + (i * 1000) / fps);
      expect(sum(steps)).toBeCloseTo(2, 6);
      expect(Math.max(...steps)).toBeLessThanOrEqual(MAX_STEP + 1e-9);
      // Never more than twice the work of a plain 120 Hz loop.
      expect(steps.length).toBeLessThanOrEqual(2 * Math.max(fps, 240));
      expect(frames.length).toBe(fps * 2 + 1);
    }
  });

  it('skips the time a hidden tab was asleep: no burst, no spiral', () => {
    const { loop, steps } = record();
    loop.frame(0);
    loop.frame(16);
    steps.length = 0;
    loop.frame(20_016);
    expect(sum(steps)).toBeLessThanOrEqual(0.1 + 1e-9);
    steps.length = 0;
    loop.frame(20_032);
    expect(sum(steps)).toBeCloseTo(0.016, 6);
  });

  it('tells every step how much of the frame is still to come', () => {
    const left: number[] = [];
    const loop = new Loop((_dt, rest) => left.push(rest), () => {});
    loop.frame(0);
    loop.frame(25);
    expect(left).toHaveLength(3);
    [2 / 120, 1 / 120, 0].forEach((v, i) => expect(left[i]).toBeCloseTo(v, 9));
  });

  it('starts from zero after a pause', () => {
    const { loop, steps } = record();
    loop.frame(0);
    loop.frame(16);
    loop.reset();
    steps.length = 0;
    loop.frame(5000);
    expect(steps).toEqual([]);
    loop.frame(5016);
    expect(sum(steps)).toBeCloseTo(0.016, 6);
  });

  it('survives a clock that stands still or jumps back', () => {
    const { loop, steps } = record();
    loop.frame(100);
    loop.frame(100);
    loop.frame(90);
    expect(steps).toEqual([]);
  });

  it('does not let the frame rate decide a race', () => {
    const track = buildTrack({ ...MAPS[0], widths: [[0, 40]], path: '900 L90@60 * L90@60 * L90@60 300 L90@60' });
    const drive = (fps: number): Car => {
      const car = new Car(track, { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 });
      car.place(0, 0);
      car.bottles = 1;
      const input: Input = noInput();
      let t = 0;
      const loop = new Loop((dt) => {
        t += dt;
        input.gas = true;
        input.left = t > 3 && t < 3.25;
        input.right = t > 3.6 && t < 3.85;
        input.drift = input.left;
        input.nitro = t > 4.5;
        car.step(dt, input, t * 1000);
      }, () => {});
      for (let i = 0; i <= fps * 7; i++) loop.frame((i * 1000) / fps);
      return car;
    };
    const base = drive(60);
    for (const fps of [30, 75, 90, 144, 240]) {
      const car = drive(fps);
      expect(Math.abs(car.progress - base.progress) / base.progress, `${fps}`).toBeLessThan(0.006);
      expect(Math.abs(car.speed - base.speed), `${fps}`).toBeLessThan(0.7);
    }
  });
});
