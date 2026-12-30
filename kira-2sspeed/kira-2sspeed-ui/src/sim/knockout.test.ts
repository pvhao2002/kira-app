import { describe, expect, it } from 'vitest';
import { Knockout } from './knockout';
import { Race, type Racer } from './race';

const field = (n: number): Racer[] => Array.from({ length: n }, (_, slot) => ({ slot, progress: 0, finishMs: null }));

describe('knockout', () => {
  it('has a mark for everyone but the last two, evenly spread before the finish', () => {
    const k = new Knockout(2, 8);
    expect(k.marks).toHaveLength(6);
    expect(k.marks[0]).toBeCloseTo(2 / 7);
    expect(k.marks[5]).toBeCloseTo(12 / 7);
    expect(new Knockout(1, 2).marks).toHaveLength(0);
  });

  it('takes the last one out once all the others have passed the mark', () => {
    const cars = field(4);
    const race = new Race(1, cars);
    const k = new Knockout(1, 4);
    [0.4, 0.35, 0.34, 0.3].forEach((p, i) => (cars[i].progress = p));
    race.update(1000);
    // The mark is at a third: the one behind it is alone there.
    expect(k.update(race.order, 1000)?.slot).toBe(3);
    expect(cars[3].out).toBe(1000);
    expect(k.update(race.order, 1000)).toBeNull();
    // Two of three are past the next mark at two thirds only when the second is.
    cars[0].progress = 0.7;
    race.update(2000);
    expect(k.update(race.order, 2000)).toBeNull();
    cars[2].progress = 0.68;
    race.update(3000);
    expect(k.update(race.order, 3000)?.slot).toBe(1);
    // The last two race for the finish.
    cars[0].progress = 0.99;
    race.update(4000);
    expect(k.update(race.order, 4000)).toBeNull();
    expect(k.next).toBeNull();
  });

  it('ranks whoever stayed in longer higher, however far the others had come', () => {
    const cars = field(3);
    const race = new Race(1, cars);
    Object.assign(cars[0], { progress: 0.5, out: 2000 });
    Object.assign(cars[1], { progress: 0.6, out: 1000 });
    cars[2].progress = 0.1;
    race.update(2500);
    expect(race.order.map((r) => r.slot)).toEqual([2, 0, 1]);
    expect(race.over).toBe(false);
    cars[2].progress = 1;
    race.update(3000);
    expect(race.over).toBe(true);
  });

  it('follows a referee somewhere else, who has also counted those who left', () => {
    const cars = field(4);
    const k = new Knockout(3, 4);
    k.follow(cars);
    expect(k.next).toBeCloseTo(1);
    cars[2].out = 500;
    k.follow(cars);
    expect(k.passed).toBe(1);
    expect(k.next).toBeCloseTo(2);
    cars[0].out = 900;
    cars[1].out = 950;
    k.follow(cars);
    expect(k.next).toBeNull();
  });

  it('lets nobody finish who is out', () => {
    const cars = field(2);
    Object.assign(cars[0], { progress: 1.2, out: 500 });
    new Race(1, cars).update(600);
    expect(cars[0].finishMs).toBeNull();
  });
});
