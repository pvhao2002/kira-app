import { describe, expect, it } from 'vitest';
import { teamScore, TEAMS } from './teams';

const row = (slot: number, ms: number | null = 1000, out = false) => ({ slot, ms, out });

describe('two teams', () => {
  it('add up the points of their places', () => {
    expect(TEAMS).toHaveLength(2);
    expect(teamScore([row(0), row(1), row(2), row(3)], (s) => s % 2)).toEqual([10 + 6, 8 + 5]);
  });

  it('have nothing for somebody who did not come home', () => {
    expect(teamScore([row(0), row(1), row(2, null), row(3, null)], (s) => s % 2)).toEqual([10, 8]);
  });

  it('are fair to the one with fewer people', () => {
    // One against two: alone in front is worth as much as two.
    const [red, blue] = teamScore([row(0), row(1), row(3)], (s) => s % 2);
    expect(red).toBe(20);
    expect(blue).toBe(14);
  });

  it('have no points at all when there is only one', () => {
    expect(teamScore([row(0), row(2)], () => 0)).toEqual([18, 0]);
  });
});
