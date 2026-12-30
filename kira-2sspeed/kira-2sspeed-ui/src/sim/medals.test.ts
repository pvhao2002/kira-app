import { describe, expect, it } from 'vitest';
import { specOf } from '../shop/drivers';
import { Car } from './car';
import { Driver } from './driver.testkit';
import { bonusFor, goalsOf, MEDALS, medalOf, medalsIn } from './medals';
import { MAPS, trackOf } from './maps';

describe('medals', () => {
  it('ask for less and less time on every street', () => {
    for (const { id } of MAPS) {
      const goals = goalsOf(id);
      expect(goals, id).toHaveLength(MEDALS.length);
      for (let i = 1; i < goals.length; i++) expect(goals[i], id).toBeLessThan(goals[i - 1]);
    }
  });

  it('name the best one a time is good for', () => {
    const [bronze, silver, , diamond] = goalsOf('ho-guom');
    expect(medalOf('ho-guom', undefined)).toBe(0);
    expect(medalOf('ho-guom', bronze + 1)).toBe(0);
    expect(medalOf('ho-guom', bronze)).toBe(1);
    expect(medalOf('ho-guom', silver)).toBe(2);
    expect(medalOf('ho-guom', diamond)).toBe(4);
    expect(medalOf('ho-guom', 1)).toBe(4);
  });

  it('pay once for every one passed on the way', () => {
    const [bronze, silver, gold, diamond] = goalsOf('prenn');
    expect(bonusFor('prenn', undefined, silver)).toBe(300);
    expect(bonusFor('prenn', silver, gold)).toBe(400);
    expect(bonusFor('prenn', gold, gold - 1)).toBe(0);
    expect(bonusFor('prenn', diamond, bronze)).toBe(0);
    expect(bonusFor('prenn', undefined, diamond)).toBe(1500);
  });

  it('are counted over all streets', () => {
    expect(medalsIn({})).toBe(0);
    expect(medalsIn({ 'ho-guom': goalsOf('ho-guom')[2], prenn: goalsOf('prenn')[0], 'khong-con': 5 })).toBe(4);
  });

  it('are within reach of the first vehicle and both drivers, diamond included', () => {
    MAPS.forEach(({ id, laps }, map) => {
      for (const who of [0, 1]) {
        const track = trackOf(map);
        const car = new Car(track, specOf([0, 0, 0, 0, 0, 0, who]));
        car.place(-5, 1.35);
        const driver = new Driver(track, true);
        let ms = -500;
        for (; car.progress < laps && ms < 600_000; ms += 1000 / 120) car.step(1 / 120, driver.drive(1 / 120, car), ms);
        expect(medalOf(id, ms), `${id} ${who} ${ms}`).toBe(4);
      }
    });
  }, 30_000);
});
