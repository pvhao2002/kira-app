import { describe, expect, it } from 'vitest';
import { expected, FLOOR, price, STARS, starsFor, tipFor } from './fares';

describe('price', () => {
  it('grows with the distance, and a car costs more than a scooter', () => {
    expect(price(300, 2)).toBeGreaterThanOrEqual(FLOOR);
    let before = 0;
    for (const m of [300, 700, 1500, 3000]) {
      expect(price(m, 2)).toBeGreaterThan(before);
      expect(price(m, 4)).toBeGreaterThan(price(m, 2));
      before = price(m, 2);
    }
  });

  it('comes in fives, and a new player can pay for two of the longest trips', () => {
    for (let m = 300; m <= 3000; m += 37) for (const wheels of [2, 4] as const) expect(price(m, wheels) % 5).toBe(0);
    expect(price(3000, 2) * 2).toBeLessThanOrEqual(500);
  });
});

describe('what a passenger thinks', () => {
  const m = 1000;
  it('is delighted by a swift, smooth ride', () => {
    expect(starsFor({ metres: m, seconds: expected(m), walls: 0 })).toBe(STARS);
  });

  it('takes a star for every two bumps and one or two for a slow ride, but always gives one', () => {
    expect(starsFor({ metres: m, seconds: expected(m), walls: 1 })).toBe(5);
    expect(starsFor({ metres: m, seconds: expected(m), walls: 2 })).toBe(4);
    expect(starsFor({ metres: m, seconds: expected(m) * 1.6, walls: 0 })).toBe(4);
    expect(starsFor({ metres: m, seconds: expected(m) * 3, walls: 0 })).toBe(3);
    expect(starsFor({ metres: m, seconds: expected(m) * 9, walls: 40 })).toBe(1);
  });

  it('tips for four and five stars only', () => {
    expect(tipFor(100, 5)).toBe(50);
    expect(tipFor(100, 4)).toBe(20);
    for (const s of [1, 2, 3]) expect(tipFor(100, s)).toBe(0);
  });
});
