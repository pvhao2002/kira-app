import { describe, expect, it } from 'vitest';
import { specOf } from '../shop/drivers';
import { Bot } from './bot';
import { Car, EV, noInput } from './car';
import { Driver } from './driver.testkit';
import { MAPS, trackOf } from './maps';
import { wrapAngle } from './math';
import { sample } from './track';
import { AHEAD, gatesOf, HALF, starsOf, TRIALS, Tryout, type Trial } from './trials';

const DT = 1 / 120;

/** Goes for the middle of the next gate instead of that of the road. */
const aim = (trial: Trial, car: Car): ReturnType<typeof noInput> => {
  const t = trackOf(trial.map);
  const keys = noInput();
  const gate = gatesOf(trial, t).find((g) => g.s > car.progress * t.span + t.start + 2);
  const i = sample(t, Math.round((gate ? gate.s : car.s + 50) / t.ds));
  const d = gate?.d ?? 0;
  const off = wrapAngle(Math.atan2(t.x[i] - t.tz[i] * d - car.x, t.z[i] + t.tx[i] * d - car.z) - car.dir);
  keys.left = off > 0.03;
  keys.right = off < -0.03;
  keys.gas = car.speed < 31;
  return keys;
};

const attempt = (trial: Trial): Tryout => {
  const t = trackOf(trial.map);
  const car = new Car(t, specOf([0, 0, 0, 0, 0, 0, 0]));
  car.place(trial.at, 0);
  const driver = new Driver(t, trial.task !== 'pho');
  const tryout = new Tryout(trial, t);
  const bots = trial.task === 'pass' ? AHEAD.map((_, i) => new Bot(t, trial.rivals![i], i + 3)) : [];
  bots.forEach((b, i) => b.place(trial.at + AHEAD[i], (i - 1) * 3));
  for (let s = 0; s < trial.seconds + 1 && !tryout.over; s += DT) {
    car.step(DT, trial.task === 'gates' ? aim(trial, car) : driver.drive(DT, car), s * 1000);
    for (const b of bots) b.step(DT, s * 1000, car.progress);
    const forward = Math.cos(car.dir - Math.atan2(t.tx[car.i], t.tz[car.i]));
    tryout.step(DT, { progress: car.progress, d: car.d, speed: car.speed, drifting: car.drifting, slip: car.slip, forward }, (car.events & EV.WALL) !== 0, bots.filter((b) => b.progress < car.progress).length);
    car.events = 0;
  }
  return tryout;
};

describe('the trials', () => {
  it('are known by their id, lie on the road, and are over within a minute', () => {
    expect(new Set(TRIALS.map((t) => t.id)).size).toBe(TRIALS.length);
    for (const t of TRIALS) {
      const { span, open } = trackOf(t.map);
      expect(MAPS[t.map], t.id).toBeDefined();
      expect(t.seconds, t.id).toBeLessThanOrEqual(60);
      // The last part of a road with an end is for stopping.
      expect(t.at + (t.reach || t.seconds * 55), t.id).toBeLessThan(open ? span - 500 : 2 * span);
      const [one, two, three] = t.stars;
      expect(t.task === 'sprint' ? one > two && two > three : one < two && two < three, t.id).toBe(true);
      if (t.task === 'gates') expect(gatesOf(t, trackOf(t.map))).toHaveLength(three);
      if (t.task === 'pass') expect(three).toBe(AHEAD.length);
    }
  });

  it('have gates that fit on the road', () => {
    for (const t of TRIALS) {
      const track = trackOf(t.map);
      for (const g of gatesOf(t, track)) expect(Math.abs(g.d) + HALF, t.id).toBeLessThan(track.hw[sample(track, Math.round(g.s / track.ds))] - 1);
    }
  });

  it('give a star for every goal that is reached', () => {
    const more = { ...TRIALS[0], stars: [2, 4, 6] as const };
    expect([0, 1, 2, 5, 6, 9].map((v) => starsOf(more, v))).toEqual([0, 0, 1, 2, 3, 3]);
    const less: Trial = { ...more, task: 'sprint', stars: [50, 40, 30] };
    expect([0, 60, 50, 35, 20].map((v) => starsOf(less, v))).toEqual([0, 0, 1, 2, 3]);
  });

  it('are worth nothing when the time is up before the finish', () => {
    const sprint = TRIALS.find((t) => t.task === 'sprint')!;
    const go = new Tryout(sprint, trackOf(sprint.map));
    for (let i = 0; i < 61 * 10 && !go.over; i++) go.step(0.1, { progress: 0, d: 0, speed: 0, drifting: false, slip: 0, forward: 1 }, false);
    expect([go.over, go.value]).toEqual([true, 0]);
  });

  it.each(TRIALS.filter((t) => t.task !== 'rush').map((t) => [t.id, t] as const))('%s can be done', (_, trial) => {
    const { value } = attempt(trial);
    expect(starsOf(trial, value), `${trial.id}: ${value}`).toBeGreaterThanOrEqual(1);
  });
});
