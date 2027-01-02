import { describe, expect, it } from 'vitest';
import { Bot } from './bot';
import { Car, noInput } from './car';
import { MAPS, trackOf } from './maps';
import { roadGates } from './gates';
import { PLACES } from './places';
import { ahead, BOARD, LEAVE, stands, stopAt, Trip } from './trip';

const loop = trackOf(0);

describe('stop', () => {
  it('lies on the right-hand side of the road, inside of it', () => {
    PLACES.forEach((list, map) => {
      const t = trackOf(map);
      for (const { s } of list) {
        const stop = stopAt(t, s);
        const i = Math.round(s / t.ds) % t.n;
        expect(stop.d).toBeGreaterThan(0);
        expect(stop.d).toBeLessThan(t.hw[i] - 1.5);
        expect(Math.hypot(stop.x - t.x[i], stop.z - t.z[i])).toBeCloseTo(stop.d, 0);
      }
    });
  });

  it('is ahead, or a little behind once it was missed', () => {
    const stop = stopAt(loop, 300);
    expect(ahead(loop, 100, stop)).toBeCloseTo(200);
    expect(ahead(loop, 320, stop)).toBeCloseTo(-20);
    expect(ahead(loop, 1200, stop)).toBeCloseTo(loop.length - 900);
  });

  it('counts only for somebody who stands in it', () => {
    const stop = stopAt(loop, 300);
    const car = new Car(loop, { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 });
    car.place(300, stop.d);
    expect(stands(loop, car, stop)).toBe(true);
    car.speed = 9;
    expect(stands(loop, car, stop)).toBe(false);
    car.place(300, -6);
    expect(stands(loop, car, stop)).toBe(false);
    car.place(320, stop.d);
    expect(stands(loop, car, stop)).toBe(false);
  });

  it('can be reached by the real car on every map', () => {
    PLACES.forEach((list, map) => {
      const t = trackOf(map);
      for (const { s } of list) {
        const stop = stopAt(t, s);
        const car = new Car(t, { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 });
        car.girth = 1.15;
        car.place(s - t.start, stop.d);
        car.step(1 / 60, noInput(), 1000);
        expect(stands(t, car, stop), `${MAPS[map].id} ${s}`).toBe(true);
      }
    });
  });
});

describe('a player', () => {
  it('can pull in with the keys: brakes in time, steers to the kerb and is noticed', () => {
    for (const map of [0, 5, 8, 16, 19]) {
      const t = trackOf(map);
      const stop = stopAt(t, PLACES[map][1].s);
      for (const vMax of [46, 48.3]) {
        const car = new Car(t, { vMax, accel: 1, handling: 1, drift: 1, nitro: 1 });
        car.place(stop.s - t.start - 180, 0);
        const input = noInput();
        const trip = new Trip(t, PLACES[map][1].s, PLACES[map][2].s);
        let seconds = 0;
        while (trip.phase === 'coming' && (seconds += 1 / 120) < 40) {
          const left = ahead(t, car.s, stop);
          const top = Math.min(22, Math.sqrt(2 * 9 * Math.max(0.1, left)));
          input.gas = car.speed < top;
          input.brake = car.speed > top + 1;
          // Towards the point some way down the lane.
          const i = car.i;
          const aim = Math.atan2(t.tx[i], t.tz[i]) - Math.atan2((left < 90 ? stop.d : 0) - car.d, 14);
          const off = Math.atan2(Math.sin(aim - car.yaw), Math.cos(aim - car.yaw));
          input.left = off > 0.04;
          input.right = off < -0.04;
          car.step(1 / 120, input, 60_000);
          trip.step(1 / 120, car);
        }
        expect(trip.phase, `${MAPS[map].id} ${vMax}`).toBe('boarding');
      }
    }
  });
});

describe('trip', () => {
  const at = (stop: { s: number; d: number }) => ({ s: stop.s, d: stop.d, speed: 0 });
  const away = { s: 700, d: 0, speed: 20 };
  const run = (trip: Trip, seconds: number, car: { s: number; d: number; speed: number }): string[] => {
    const seen: string[] = [];
    for (let k = 0; k < seconds * 60; k++) {
      const next = trip.step(1 / 60, car);
      if (next) seen.push(next);
    }
    return seen;
  };

  it('goes from step to step, each only when the vehicle stands where it should', () => {
    const trip = new Trip(loop, 262, 1040);
    expect(trip.metres).toBeCloseTo(778);
    expect(trip.target?.s).toBe(262);
    expect(run(trip, 5, away)).toEqual([]);
    expect(run(trip, BOARD + 0.1, at(trip.pick))).toEqual(['boarding', 'riding']);
    expect(trip.target?.s).toBe(1040);
    trip.bump();
    expect(run(trip, 3, away)).toEqual([]);
    expect(trip.seconds).toBeGreaterThan(2.9);
    expect(run(trip, LEAVE + 0.1, at(trip.drop))).toEqual(['leaving', 'done']);
    expect(trip.target).toBeNull();
    expect(trip.walls).toBe(1);
  });

  it('does not end where it began: whoever drives off with a passenger has to go somewhere first', () => {
    const trip = new Trip(loop, 262, 1040);
    run(trip, BOARD + 0.1, at(trip.pick));
    expect(trip.phase).toBe('riding');
    expect(run(trip, 2, at(trip.pick))).toEqual([]);
  });

  it('counts bumps only while somebody is on board, one every half second at most', () => {
    const trip = new Trip(loop, 262, 1040);
    trip.bump();
    run(trip, BOARD + 0.1, at(trip.pick));
    trip.bump();
    trip.bump();
    run(trip, 0.6, away);
    trip.bump();
    expect(trip.walls).toBe(2);
  });
});

describe('a trip over several streets', () => {
  const g = roadGates(0)[0];
  const far = { s: 5, d: 0, speed: 20 };

  it('goes to the gate, and only driving through it goes on', () => {
    const trip = new Trip(loop, 262, 1040, { gate: g });
    trip.go('riding');
    expect(trip.target?.s).toBe(g.s);
    for (let k = 0; k < 120; k++) expect(trip.step(1 / 60, { s: trip.target!.s, d: trip.target!.d, speed: 0 })).toBeNull();
  });

  it('is taken up behind the gate with everything that was before', () => {
    const t = trackOf(g.to.map);
    const on = new Trip(t, 500, 900, { metres: 2400, since: { seconds: 40, walls: 3, spilt: 0.2 } });
    expect(on).toMatchObject({ phase: 'riding', seconds: 40, walls: 3, spilt: 0.2, metres: 2400 });
    expect(on.target?.s).toBe(900);
    on.step(0.5, far);
    expect(on.seconds).toBeCloseTo(40.5);
  });
});

describe('a bowl of soup', () => {
  it('spills with every bump and, slowly, in a slide; never more than all of it', () => {
    const trip = new Trip(loop, 262, 1040);
    trip.slide(1);
    trip.bump();
    expect(trip.spilt).toBe(0);
    trip.go('riding');
    trip.slide(1);
    const slid = trip.spilt;
    expect(slid).toBeGreaterThan(0);
    trip.bump();
    expect(trip.spilt).toBeGreaterThan(slid * 2);
    trip.slide(100);
    expect(trip.spilt).toBe(1);
  });
});

describe('a computer driver', () => {
  it('stops at the kerb where it is told to on every map, waits there and drives on', () => {
    PLACES.forEach((list, map) => {
      const t = trackOf(map);
      const stop = stopAt(t, list[1].s);
      const bot = new Bot(t, 0.5, 3);
      bot.place(stop.s - t.start - 250, 0);
      bot.call(stop, 22);
      let n = 0;
      while (!stands(t, bot, stop) && n < 60 * 40) {
        bot.step(1 / 60, 1e6, 0);
        n++;
      }
      expect(stands(t, bot, stop), MAPS[map].id).toBe(true);
      for (let k = 0; k < 180; k++) bot.step(1 / 60, 1e6, 0);
      expect(stands(t, bot, stop), MAPS[map].id).toBe(true);
      bot.call(null, 22);
      for (let k = 0; k < 240; k++) bot.step(1 / 60, 1e6, 0);
      expect(Math.abs(ahead(t, bot.s, stop)), MAPS[map].id).toBeGreaterThan(15);
      expect(bot.speed).toBeLessThanOrEqual(22.5);
    });
  });

  it('goes round to a stop that lies less than half a lap behind', () => {
    const stop = stopAt(loop, 30);
    const bot = new Bot(loop, 0.5, 3);
    bot.place(stop.s + loop.length * 0.47 - loop.start, 0);
    bot.call(stop, 22);
    for (let n = 0; n < 60 * 90 && !stands(loop, bot, stop); n++) bot.step(1 / 60, 1e6, 0);
    expect(stands(loop, bot, stop)).toBe(true);
  });
});
