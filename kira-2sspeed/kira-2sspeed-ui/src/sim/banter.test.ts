import { describe, expect, it } from 'vitest';
import { Banter } from './banter';
import type { Racer } from './race';

const at = (...slots: number[]): Racer[] => slots.map((slot) => ({ slot, progress: 0, finishMs: null }));

describe('computer drivers', () => {
  it('have something to say when they are passed or pass, not every time', () => {
    const b = new Banter(0, () => 0);
    expect(b.step(0.1, at(1, 0, 2))).toBeNull();
    const said = b.step(0.1, at(0, 1, 2))!;
    expect(said.slot).toBe(1);
    // Just now somebody spoke.
    expect(b.step(0.1, at(1, 0, 2))).toBeNull();
    for (let t = 0; t < 12; t += 0.1) expect(b.step(0.1, at(1, 0, 2))).toBeNull();
    expect(b.step(0.1, at(1, 2, 0))!.slot).toBe(2);
  });

  it('sometimes keep it to themselves', () => {
    const b = new Banter(0, () => 0.99);
    b.step(0.1, at(1, 0));
    expect(b.step(0.1, at(0, 1))).toBeNull();
  });

  it('say other things to whom they pass than to who passes them', () => {
    const passed = new Banter(0, () => 0);
    passed.step(0.1, at(1, 0));
    const passing = new Banter(0, () => 0);
    passing.step(0.1, at(0, 1));
    expect(passed.step(0.1, at(0, 1))!.n).not.toBe(passing.step(0.1, at(1, 0))!.n);
  });
});
