import { describe, expect, it } from 'vitest';
import { Bot } from './bot';
import { HELD_MS, Hunt, reaches, REST_MS } from './hunt';
import { MAPS, trackOf } from './maps';
import { gridSpot, Race, type Racer } from './race';

const field = (n: number): Racer[] => Array.from({ length: n }, (_, slot) => ({ slot, progress: 0, finishMs: null }));
const at = (x: number, z: number, yaw = 0) => ({ x, y: 0, z, yaw });

describe('the one who catches', () => {
  it('reaches what is right in front or beside, and no further', () => {
    const me = at(0, 0);
    expect(reaches(me, at(0, 4.6))).toBe(true);
    expect(reaches(me, at(0, 6))).toBe(false);
    expect(reaches(me, at(2.2, 0))).toBe(true);
    expect(reaches(me, at(3, 0))).toBe(false);
    // Turned to the side.
    expect(reaches(at(0, 0, Math.PI / 2), at(4.6, 0))).toBe(true);
    expect(reaches(me, { ...at(0, 2), y: 6 })).toBe(false);
  });

  it('waits at the start, and whoever has just been caught rests a little', () => {
    const hunt = new Hunt(field(3), 0);
    const near = [at(0, 0), at(0, 3), at(0, 6)];
    expect(hunt.step(HELD_MS - 1, near)).toBe(-1);
    expect(hunt.step(HELD_MS + REST_MS + 1, near)).toBe(1);
    expect([hunt.hunts(0), hunt.hunts(1), hunt.hunts(2)]).toEqual([true, true, false]);
    expect(hunt.step(HELD_MS + REST_MS + 50, near)).toBe(-1);
    expect(hunt.step(HELD_MS + 2 * REST_MS + 60, near)).toBe(2);
    expect(hunt.catches).toEqual([1, 1, 0]);
    expect(hunt.running).toBe(0);
  });

  it('does not catch anybody who is home', () => {
    const two = field(2);
    two[1].finishMs = 50_000;
    expect(new Hunt(two, 0).step(60_000, [at(0, 0), at(0, 2)])).toBe(-1);
  });

  it('is placed by what has been caught: two points each, five for getting home', () => {
    const order = (ms: (number | null)[], ...taken: [number, number, number][]): number[] => {
      const all = field(4);
      const hunt = new Hunt(all, 2);
      const race = new Race(1, all);
      ms.forEach((v, n) => (all[n].finishMs = v));
      for (const [who, by, when] of taken) hunt.take(who, by, when);
      hunt.count();
      race.update(90_000);
      return race.order.map((r) => r.slot);
    };
    expect(order([null, null, null, null], [0, 2, 20_000], [1, 2, 30_000], [3, 0, 40_000])).toEqual([2, 0, 3, 1]);
    expect(order([null, 70_000, null, 65_000], [0, 2, 20_000])).toEqual([3, 1, 2, 0]);
  });

  it('has no finish', () => {
    const all = field(2);
    new Hunt(all, 0);
    all[0].progress = all[1].progress = 1.2;
    const race = new Race(1, all);
    race.update(60_000);
    expect(all.map((r) => r.finishMs)).toEqual([null, 60_000]);
    expect(race.over).toBe(true);
  });
});

it('leaves some and gets some, among computer drivers', () => {
  const share: number[] = [];
  for (const id of ['nguyen-hue', 'ho-guom', 'bui-vien', 'phan-dinh-phung', 'tran-duy-hung']) {
    const map = MAPS.findIndex((m) => m.id === id);
    const track = trackOf(map);
    const laps = MAPS[map].laps;
    for (let seed = 1; seed <= 4; seed++) {
      const bots = Array.from({ length: 8 }, (_, i) => new Bot(track, 0.2 + ((i * 3 + seed) % 8) * 0.08, seed * 31 + i));
      bots.forEach((b, i) => b.place(gridSpot(i).s, gridSpot(i).d));
      const all = field(8);
      const hunt = new Hunt(all, seed % 8);
      const race = new Race(laps, all);
      let ms = 0;
      while (ms < 300_000 && hunt.running > 0) {
        ms += 1000 / 60;
        Bot.spread(bots, 1 / 60);
        hunt.lead(bots, bots, track.span);
        for (const [n, b] of bots.entries()) {
          if (!hunt.hunts(n) || ms > HELD_MS) b.step(1 / 60, ms, b.progress);
          all[n].progress = b.progress;
        }
        race.update(ms);
        const caught = hunt.step(ms, bots);
        if (caught >= 0) bots[caught].spin();
      }
      expect(ms).toBeLessThan(300_000);
      share.push(all.filter((r) => r.finishMs !== null).length);
    }
  }
  const mean = share.reduce((a, b) => a + b) / share.length;
  expect(mean).toBeGreaterThan(1.5);
  expect(mean).toBeLessThan(5);
  expect(Math.max(...share)).toBeLessThan(8);
});
