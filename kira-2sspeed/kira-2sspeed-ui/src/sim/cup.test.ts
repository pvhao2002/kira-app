import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Cup, CUPS, POINTS, prize } from './cup';

const row = (slot: number, ms: number | null, out = false) => ({ slot, name: `P${slot}`, ms, progress: 1, out });

describe('a cup', () => {
  it('adds up the points of its legs, and names the best first', () => {
    const cup = new Cup(3);
    expect(cup.add([row(1, 60_000), row(0, 61_000), row(2, null)])).toEqual({
      leg: 1, legs: 3, table: [{ slot: 1, name: 'P1', points: 10, won: 10 }, { slot: 0, name: 'P0', points: 8, won: 8 }, { slot: 2, name: 'P2', points: 0, won: 0 }],
    });
    expect(cup.points(0)).toBe(8);
    expect(cup.over).toBe(false);
    expect(cup.add([row(2, 60_000), row(0, 61_000), row(1, null)]).table.map((s) => [s.slot, s.points])).toEqual([[0, 16], [2, 10], [1, 10]]);
    cup.add([row(1, 60_000), row(2, 61_000), row(0, null)]);
    expect(cup.over).toBe(true);
  });

  it('has points for the place of whoever was taken out', () => {
    const { table } = new Cup(3).add([row(0, 60_000), row(1, 61_000), row(2, null, true), row(3, null, true)]);
    expect(table.map((s) => s.won)).toEqual([10, 8, 6, 5]);
  });

  it('pays the first three, more for more legs and among friends', () => {
    expect([1, 2, 3, 4].map((rank) => prize(rank, 3, false))).toEqual([600, 390, 210, 0]);
    expect(prize(1, 5, true)).toBe(1500);
  });

  it('is the same on both sides', () => {
    const java = (name: string): string => readFileSync(`../kira-2sspeed-service/src/main/java/com/kira/speed/race/${name}.java`, 'utf8');
    expect(java('Room')).toContain(`int[] POINTS = {${POINTS.join(', ')}}`);
    expect(java('Rooms')).toContain(`CUPS = Set.of(${CUPS.join(', ')})`);
  });
});
