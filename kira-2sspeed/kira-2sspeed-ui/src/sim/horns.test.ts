import { describe, expect, it } from 'vitest';
import { blocked, Horns, loudness } from './horns';

describe('horns', () => {
  it('sound at once, and again and again while the button is down', () => {
    const horns = new Horns(2);
    const heard: number[] = [];
    for (let k = 0; k < 60; k++) for (const n of [0, 1]) if (horns.step(n, n === 1 && k < 48, 1 / 60)) heard.push(k);
    expect(heard[0]).toBe(0);
    expect(heard.length).toBeGreaterThan(1);
    expect(heard.length).toBeLessThan(5);
    expect(heard.at(-1)).toBeLessThan(48);
  });

  it('answer every tap', () => {
    const horns = new Horns(1);
    let heard = 0;
    for (let k = 0; k < 4; k++) {
      heard += Number(horns.step(0, true, 0.1));
      horns.step(0, false, 0.1);
    }
    expect(heard).toBe(4);
  });

  it('are heard less from far away', () => {
    expect(loudness(0)).toBe(1);
    expect(loudness(40)).toBeLessThan(0.6);
    expect(loudness(40)).toBeGreaterThan(0.05);
    expect(loudness(200)).toBe(0);
  });

  it('are what somebody uses who is held up, not whoever drives by', () => {
    const slow = { s: 100, d: 1, speed: 15 };
    expect(blocked({ s: 92, d: 1.4, speed: 24 }, slow, 1000)).toBe(true);
    expect(blocked({ s: 92, d: 5, speed: 24 }, slow, 1000)).toBe(false);
    expect(blocked({ s: 60, d: 1, speed: 24 }, slow, 1000)).toBe(false);
    expect(blocked({ s: 104, d: 1, speed: 24 }, slow, 1000)).toBe(false);
    expect(blocked({ s: 92, d: 1, speed: 14 }, slow, 1000)).toBe(false);
    // Over the line where a lap ends.
    expect(blocked({ s: 996, d: 1, speed: 24 }, { ...slow, s: 4 }, 1000)).toBe(true);
  });
});
