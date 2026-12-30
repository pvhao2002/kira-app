import { beforeEach, describe, expect, it } from 'vitest';
import { Car } from './car';
import { CHUOI, COI, DEP, ITEMS, KHOI, MIA, NON, roll, Skirmish, type Happening } from './items';
import { trackOf } from './maps';
import { rng } from './math';

const track = trackOf(1);
const SPEC = { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 };
let cars: Car[];
let log: string[];
let game: Skirmish;
/** Vehicles at these metres after the start, first is number 0. */
const line = (...at: [s: number, d: number][]): void => {
  cars = at.map(([s, d]) => {
    const c = new Car(track, SPEC);
    c.place(s, d);
    return c;
  });
  log = [];
  const on: Happening = (what, i) => void log.push(`${what} ${i}`);
  game = new Skirmish(track, cars.map((body) => ({ body, gone: false })), on);
};
const run = (seconds: number, from = 0): void => {
  for (let t = 0; t < seconds; t += 1 / 60) game.step(1 / 60, from + t * 1000);
};
const use = (i: number, item: number, to = -1, ms = 0): void => game.use(i, item, to, cars[i].s, cars[i].d, ms);

describe('what comes out of a box', () => {
  const many = (rank: number): number[] => {
    const random = rng(5);
    const n = ITEMS.map(() => 0);
    for (let i = 0; i < 4000; i++) n[roll(rank, 8, random)]++;
    return n;
  };

  it('keeps its places: they are sent', () => {
    expect(ITEMS.map((i) => i.id)).toEqual(['mia', 'chuoi', 'dep', 'non', 'khoi', 'coi']);
  });

  it('is of no use against somebody in front for the leader', () => {
    expect(many(1)[DEP] + many(1)[KHOI]).toBe(0);
  });

  it('is stronger for those behind', () => {
    const [first, last] = [many(1), many(8)];
    expect(last[MIA]).toBeGreaterThan(first[MIA] * 1.3);
    expect(last[CHUOI]).toBeLessThan(first[CHUOI] / 1.3);
    for (const n of last) expect(n).toBeGreaterThan(0);
  });

  it('works alone on the road', () => {
    expect(roll(1, 1, () => 0.999)).toBeLessThan(ITEMS.length);
  });
});

describe('a banana skin', () => {
  beforeEach(() => line([100, 0], [60, 0], [60, 6]));

  it('lies behind whoever dropped it, and turns the next one round, once', () => {
    use(0, CHUOI);
    expect(game.peels.filter((p) => p.on)).toHaveLength(1);
    cars[1].place(95, 0);
    run(0.1);
    expect(log).toEqual(['hit 1']);
    cars[2].place(95, 0);
    run(0.1, 200);
    expect(log).toEqual(['hit 1']);
  });

  it('does not hurt whoever has just dropped it, but later it does', () => {
    use(0, CHUOI);
    cars[0].place(95, 0);
    run(0.5);
    expect(log).toEqual([]);
    run(0.1, 3000);
    expect(log).toEqual(['hit 0']);
  });

  it('is missed by whoever drives past', () => {
    use(0, CHUOI);
    cars[1].place(95, 4);
    run(0.2);
    expect(log).toEqual([]);
  });

  it('never fills the road', () => {
    for (let i = 0; i < 100; i++) use(0, CHUOI);
    expect(game.peels.filter((p) => p.on).length).toBeLessThanOrEqual(24);
  });
});

describe('a slipper', () => {
  it('catches the one it is thrown at, not those in between', () => {
    line([40, 0], [80, 1], [120, -3]);
    use(0, DEP, 2);
    run(3);
    expect(log).toEqual(['hit 2']);
    expect(game.sandals.every((s) => !s.on)).toBe(true);
  });

  it('crosses the finish line of a loop', () => {
    line([track.span - 30, 0], [track.span + 40, 0]);
    use(0, DEP, 1);
    run(3);
    expect(log).toEqual(['hit 1']);
  });

  it('comes down again when nobody is in front', () => {
    line([40, 0], [10, 0]);
    use(0, DEP);
    run(4);
    expect(log).toEqual([]);
    expect(game.sandals.every((s) => !s.on)).toBe(true);
  });
});

describe('the hat', () => {
  it('takes one blow and is gone', () => {
    line([40, 0], [80, 0]);
    use(1, NON);
    expect(game.covered(1, 0)).toBe(true);
    use(0, DEP, 1);
    run(3);
    expect(log).toEqual(['saved 1']);
    expect(game.covered(1, 3000)).toBe(false);
    use(0, DEP, 1, 3000);
    run(3, 3000);
    expect(log).toEqual(['saved 1', 'hit 1']);
  });

  it('does not last for ever', () => {
    line([40, 0]);
    use(0, NON);
    expect(game.covered(0, 60_000)).toBe(false);
  });
});

describe('the rest', () => {
  it('a drink is for oneself, smoke for the one in front', () => {
    line([40, 0], [80, 0]);
    use(0, MIA);
    use(0, KHOI, 1);
    expect(log).toEqual(['drink 0', 'smoke 1']);
  });

  it('the horn pushes away everybody near', () => {
    line([40, 0], [45, 3], [90, 0]);
    use(0, COI);
    expect(log).toEqual(['honk 0', 'shove 1']);
  });

  it('nobody is hit again before they have recovered', () => {
    line([40, 0], [80, 0]);
    use(0, DEP, 1);
    use(0, DEP, 1);
    run(3);
    expect(log).toEqual(['hit 1']);
  });

  it('leaves those alone who are out of it', () => {
    line([40, 0], [45, 0]);
    game = new Skirmish(track, [{ body: cars[0], gone: false }, { body: cars[1], gone: true }], (what, i) => void log.push(`${what} ${i}`));
    use(0, COI);
    use(0, DEP, 1);
    run(3);
    expect(log).toEqual(['honk 0']);
  });
});
