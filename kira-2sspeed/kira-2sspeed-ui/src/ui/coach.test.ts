import { describe, expect, it } from 'vitest';
import { EV } from '../sim/car';
import { Coach } from './coach';

const car = (over = {}): Parameters<Coach['step']>[1] => ({ speed: 20, drifting: false, bottles: 0, nitroT: 0, ...over });
const run = (coach: Coach, seconds: number, c = car(), events = 0): string | null => {
  for (let t = 0; t < seconds; t += 0.1) coach.step(0.1, c, events);
  return coach.hint;
};

describe('the coach', () => {
  it('goes on when the player has done it', () => {
    const coach = new Coach('keys');
    expect(run(coach, 0.1, car({ speed: 0 }))).toMatch(/↑/);
    expect(run(coach, 5)).toMatch(/Shift/);
    expect(run(coach, 2, car({ drifting: true }))).toMatch(/Phun nhỏ/);
    expect(run(coach, 0.1, car(), EV.MINI)).toBeNull();
    expect(run(coach, 0.1, car({ bottles: 1 }))).toMatch(/Ctrl/);
    expect(run(coach, 0.1, car({ nitroT: 1 }))).toBeNull();
    expect(run(coach, 30, car({ bottles: 1 }))).toBeNull();
  });

  it('puts a full bottle first and does not insist', () => {
    const coach = new Coach('keys');
    expect(run(coach, 0.1, car({ bottles: 1 }))).toMatch(/Ctrl/);
    expect(run(coach, 13, car({ bottles: 1, speed: 0 }))).toMatch(/↑/);
    expect(run(coach, 60, car({ bottles: 1, speed: 0 }))).toBeNull();
  });

  it('speaks of thumbs to thumbs', () => {
    for (const by of ['arrows', 'wheel'] as const) {
      const coach = new Coach(by);
      const said = new Set<string>();
      for (let i = 0; i < 800; i++) {
        coach.step(0.1, car({ bottles: i > 300 ? 1 : 0 }), 0);
        if (coach.hint) said.add(coach.hint);
      }
      expect(said.size).toBe(3);
      expect([...said].join()).not.toMatch(/Shift|Ctrl|↑|Phun nhỏ/);
    }
  });
});
