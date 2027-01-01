import { describe, expect, it } from 'vitest';
import { MAPS } from '../sim/maps';
import { bonusOf, calendar, dateOf, dayOf, newDaily, noteDay, playDaily, streetOf, streakOn, tasksOf, type RaceFacts } from './daily';

const race = (over: Partial<RaceFacts> = {}): RaceFacts => ({ map: 0, finished: true, rank: 4, field: 8, drift: 0, nitros: 0, walls: 3, ...over });
/** A day with the task that is wanted. */
const dayWith = (words: string): [number, number] => {
  for (let day = 20_000; ; day++) {
    const at = tasksOf(day).findIndex((t) => t.text.includes(words));
    if (at > 0) return [day, at];
  }
};

describe('a day', () => {
  it('begins at midnight in Vietnam', () => {
    const midnight = Date.UTC(2026, 11, 30, 17);
    expect(dayOf(midnight) - dayOf(midnight - 1)).toBe(1);
    expect(dayOf(midnight + 86_399_999)).toBe(dayOf(midnight));
  });

  it('has its street, and every street has its day', () => {
    const streets = MAPS.map((_, i) => streetOf(20_000 + i));
    expect(new Set(streets).size).toBe(MAPS.length);
    streets.forEach((s, i) => i > 0 && expect(s).not.toBe(streets[i - 1]));
  });

  it('has three tasks, the first of them its street', () => {
    for (let day = 20_000; day < 20_050; day++) {
      const tasks = tasksOf(day);
      expect(new Set(tasks.map((t) => t.text)).size).toBe(3);
      expect(tasks[0].text).toContain(MAPS[streetOf(day)].name);
    }
  });
});

describe('races of a day', () => {
  it('finish tasks once, and pay for them once', () => {
    const day = 20_000;
    const daily = newDaily();
    const first = playDaily(daily, day, race({ map: streetOf(day) }));
    expect(first.coins).toBe(150 + 50);
    expect(first.lines.join()).toContain('Chuỗi 1 ngày');
    expect(playDaily(daily, day, race({ map: streetOf(day) })).lines.join()).not.toContain(MAPS[streetOf(day)].name);
  });

  it('add up', () => {
    const [day, at] = dayWith('Drift');
    const daily = newDaily();
    playDaily(daily, day, race({ map: -1, drift: 12 }));
    expect(daily.done[at]).toBe(12);
    const { lines } = playDaily(daily, day, race({ map: -1, drift: 12 }));
    expect(lines.join()).toContain('Drift');
    expect(daily.done[at]).toBe(20);
  });

  it('pay more for all three', () => {
    const day = 20_001;
    const daily = newDaily();
    const best = race({ map: streetOf(day), rank: 1, drift: 99, nitros: 99, walls: 0 });
    let coins = 0;
    for (let i = 0; i < 4; i++) coins += playDaily(daily, day, best).coins;
    expect(coins).toBe(3 * 150 + 300 + 50);
  });

  it('do nothing for tasks when the race was given up, apart from what was done on the way', () => {
    const daily = newDaily();
    const day = 20_000;
    expect(playDaily(daily, day, race({ map: streetOf(day), finished: false, rank: 1, walls: 0 })).coins).toBe(0);
  });

  it('are forgotten the next day, while the streak grows and breaks', () => {
    const daily = newDaily();
    for (let i = 0; i < 9; i++) playDaily(daily, 20_000 + i, race({ map: streetOf(20_000 + i) }));
    expect(daily.streak).toBe(9);
    expect(streakOn(daily, 20_009)).toBe(9);
    expect(bonusOf(9)).toBe(350);
    expect(streakOn(daily, 20_010)).toBe(0);
    playDaily(daily, 20_011, race({ map: streetOf(20_011) }));
    expect(daily.streak).toBe(1);
  });
});

describe('the calendar', () => {
  it('shows two weeks, today last', () => {
    const all = calendar(20_000);
    expect(all).toHaveLength(14);
    expect(all.at(-1)).toBe(20_000);
    expect(all[0]).toBe(19_987);
  });

  it('keeps the fastest time of each day, and forgets what is no longer shown', () => {
    const days: Record<string, number> = { 19_980: 70_000, 19_990: 80_000 };
    noteDay(days, 19_990, 75_000, 20_000);
    noteDay(days, 19_990, 90_000, 20_000);
    noteDay(days, 20_000, 88_000, 20_000);
    expect(days).toEqual({ 19_990: 75_000, 20_000: 88_000 });
  });

  it('calls a day by its date in Vietnam', () => {
    expect(dateOf(dayOf(Date.UTC(2026, 11, 31, 18)))).toBe('1/1');
  });
});
