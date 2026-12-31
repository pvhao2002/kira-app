import { describe, expect, it } from 'vitest';
import { Car, noInput, type Input } from '../sim/car';
import { Driver } from '../sim/driver.testkit';
import { MAPS, trackOf } from '../sim/maps';
import { buildTrack } from '../sim/track';
import { CARS, ITEMS, type Look } from './catalog';
import { DRIVERS, driverOf, specOf, STATS } from './drivers';

const ALEX: Look = [0, 0, 0, 0, 0, 0, 0];
const ELENA: Look = [0, 0, 0, 0, 0, 0, 1];
const ALL = DRIVERS.map((_, who): Look => [0, 0, 0, 0, 0, 0, who]);
const DT = 1 / 120;
/** Room to slide without meeting a wall. */
const OPEN = buildTrack({ ...MAPS[0], id: 'thu', widths: [[0, 500]], heights: [[0, 0]], pads: [], path: '* L90@300 * L90@300 3000 L90@300 3000 L90@300' });

describe('the drivers', () => {
  it('are the people a player can be, in the same order', () => {
    expect(DRIVERS.map((d) => d.name)).toEqual(ITEMS.who.map((w) => w.name));
    expect(driverOf(ALEX).name).toBe('Alex');
    expect(driverOf(ELENA).name).toBe('Elena');
  });

  it('drive like the first one when a save names nobody', () => {
    const broken = [0, 0, 0, 0, 0, 0, 99] as Look;
    expect(driverOf(broken)).toBe(DRIVERS[0]);
    expect(specOf(broken)).toEqual(specOf(ALEX));
    expect(specOf([99, 0, 0, 0, 0, 0, 0])).toEqual(specOf(ALEX));
  });

  it('are as good as each other added up', () => {
    const sum = (i: number): number => STATS.reduce((n, { key }) => n + DRIVERS[i].stats[key], 0);
    for (const i of DRIVERS.keys()) expect(sum(i), DRIVERS[i].name).toBe(sum(0));
  });
});

describe('what the drivers say', () => {
  it('is their own, short enough to read at full speed, and there is some for everything that happens', () => {
    const all = new Set<string>();
    for (const { name, radio } of DRIVERS) {
      for (const [cue, lines] of Object.entries(radio)) {
        expect(lines.length, `${name} ${cue}`).toBeGreaterThan(cue === 'last' || cue === 'win' || cue === 'done' ? 0 : 1);
        for (const line of lines) {
          expect(line.length, line).toBeLessThanOrEqual(32);
          expect(all.has(line), line).toBe(false);
          all.add(line);
        }
      }
    }
  });
});

describe('what a driver does to a vehicle', () => {
  it('is what the bars say: a longer one is a stronger vehicle', () => {
    const [a, e] = [specOf(ALEX), specOf(ELENA)];
    const [bars, hers] = [DRIVERS[0].stats, DRIVERS[1].stats];
    expect(Math.sign(e.vMax - a.vMax)).toBe(Math.sign(hers.top - bars.top));
    expect(Math.sign(e.drift - a.drift)).toBe(Math.sign(hers.grip - bars.grip));
    expect(Math.sign(e.handling - a.handling)).toBe(Math.sign(hers.grip - bars.grip));
    expect(Math.sign(e.nitro - a.nitro)).toBe(Math.sign(hers.boost - bars.boost));
    // He is the one for drifting, she the one for speed and N2O.
    expect(a.drift).toBeGreaterThan(e.drift);
    expect(e.vMax).toBeGreaterThan(a.vMax);
    expect(e.nitro).toBeGreaterThan(a.nitro);
  });

  it('is a few percent, on every vehicle, and leaves the vehicle in the shop as it was', () => {
    const before = structuredClone(CARS);
    CARS.forEach(({ spec }, car) => {
      for (const who of DRIVERS.keys()) {
        const mine = specOf([car, 0, 0, 0, 0, 0, who]);
        for (const key of Object.keys(spec) as (keyof typeof spec)[]) {
          expect(mine[key] / spec[key], `${key} ${who}`).toBeGreaterThan(0.9);
          expect(mine[key] / spec[key], `${key} ${who}`).toBeLessThan(1.15);
        }
        expect(mine.accel).toBe(spec.accel);
      }
    });
    expect(CARS).toEqual(before);
  });

  it('shows on the road: she runs faster and burns N2O longer, he fills the bottle sooner in the same slide', () => {
    const drive = (look: Look, seconds: number, keys: Partial<Input>, car = new Car(OPEN, specOf(look))): Car => {
      if (car.s === 0) car.place(200, 0);
      for (let i = 0; i < seconds / DT; i++) car.step(DT, { ...noInput(), gas: true, ...keys }, 5000 + i);
      return car;
    };
    const [his, hers] = [ALEX, ELENA].map((look) => drive(look, 9, {}));
    expect(hers.speed).toBeGreaterThan(his.speed);
    for (const car of [his, hers]) {
      drive(ALEX, 1.2, { left: true, drift: true }, car);
      expect(car.drifting).toBe(true);
    }
    expect(his.gauge).toBeGreaterThan(hers.gauge);
    for (const car of [his, hers]) {
      car.bottles = 1;
      drive(ALEX, DT, { nitro: true }, car);
    }
    expect(hers.nitroT).toBeGreaterThan(his.nitroT);
  });

  it.each([['drifts', true], ['does not drift', false]])('is fair: for a player who %s nobody is more than 1 % ahead', (_, drifts) => {
    /** Seconds for a race on every street, from eight places on the grid each: one run alone is mostly luck. */
    const tour = (look: Look): number => {
      let seconds = 0;
      for (let map = 0; map < MAPS.length; map++) {
        const track = trackOf(map);
        for (let start = 0; start < 8; start++) {
          const car = new Car(track, specOf(look));
          car.place(-8 - start * 5, (start % 3 - 1) * 2);
          const driver = new Driver(track, drifts);
          let t = 0;
          const { laps } = MAPS[map];
          for (; t < 200 && car.progress < laps; t += DT) car.step(DT, driver.drive(DT, car), 5000 + t * 1000);
          expect(car.progress).toBeGreaterThanOrEqual(laps);
          seconds += t;
        }
      }
      return seconds;
    };
    const times = ALL.map(tour);
    expect(Math.max(...times) / Math.min(...times) - 1, times.map(Math.round).join()).toBeLessThan(0.01);
  }, 40_000);
});
