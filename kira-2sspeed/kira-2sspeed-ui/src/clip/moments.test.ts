import { describe, expect, it } from 'vitest';
import type { Pose } from '../sim/car';
import { Moments } from './moments';

const DT = 0.05;
const pose = (over: Partial<Pose> = {}): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, dir: 0, speed: 30, steer: 0, vy: 0, airborne: false, drifting: false, driftSide: 0, nitroT: 0, boostT: 0, road: 0, ...over });
/** `at`: what happens at a given time. */
const run = (seconds: number, at: (t: number) => Partial<Pose>, gap: (t: number) => number = () => -50): Moments => {
  const m = new Moments((n) => ['Tèo'][n]);
  for (let t = 0; t < seconds; t += DT) m.note(t * 1000, DT, pose(at(t)), [gap(t)]);
  return m;
};

describe('the best moment of a race', () => {
  it('is there only when something has happened', () => {
    expect(run(20, () => ({})).best).toBeNull();
  });

  it('is the end of the longest drift', () => {
    const m = run(30, (t) => ({ drifting: (t > 8 && t < 9) || (t > 15 && t < 18) }));
    expect(m.best!.ms).toBeGreaterThan(16_500);
    expect(m.best!.ms).toBeLessThan(18_200);
    expect(m.best!.words).toMatch(/^Drift [23],\d giây$/);
  });

  it('is passing somebody close by, not somebody far away', () => {
    const m = run(30, () => ({}), (t) => (t - 12) * 4);
    expect(m.best!.ms / 1000).toBeCloseTo(12.4, 0);
    expect(m.best!.words).toBe('Vượt Tèo');
    // Put back on the road, or a rival who has gone: a leap is not a pass.
    expect(run(30, () => ({}), (t) => (t < 12 ? -60 : 60)).best).toBeNull();
  });

  it('does not count the crush at the start', () => {
    expect(run(30, () => ({}), (t) => (t - 3) * 4).best).toBeNull();
  });

  it('is a flight', () => {
    const m = run(20, (t) => ({ airborne: t > 10 && t < 11.2, y: t > 10 && t < 11.2 ? 2 : 0 }));
    expect(m.best!.words).toBe('Bay lên trời');
  });

  it('is what the rules of the race say, when that is more', () => {
    const m = new Moments(() => '');
    for (let t = 0; t < 20; t += DT) {
      if (Math.abs(t - 10) < 0.01) m.hit(6, 'Về nhất!');
      m.note(t * 1000, DT, pose({ drifting: t > 5 && t < 5.5 }), []);
    }
    expect(m.best!.words).toBe('Về nhất!');
    expect(m.best!.ms / 1000).toBeCloseTo(10, 0);
  });
});
