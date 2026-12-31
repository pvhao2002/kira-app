import { describe, expect, it } from 'vitest';
import { Bot } from './bot';
import { Car } from './car';
import { Driver } from './driver.testkit';
import { fieldOf, FORM, nextForm } from './form';
import { MAPS, trackOf } from './maps';
import { rng } from './math';
import { gridSpot } from './race';

const DT = 1 / 60;
/** Somebody who drifts and boosts, one who only steers, and one who forgets the bottle and lifts all the time. */
type Player = 'good' | 'fair' | 'new';

/** A race against seven. Where the player ends up, how far apart the others are, and how much of it somebody was near. */
function race(map: number, skill: number, player: Player, seed: number) {
  const track = trackOf(map);
  const { laps } = MAPS[map];
  const random = rng(seed);
  const car = new Car(track, { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 });
  car.place(gridSpot(0).s, gridSpot(0).d);
  const driver = new Driver(track, player === 'good');
  const bots = fieldOf(skill, 7, random).map((s, i) => {
    const bot = new Bot(track, s, 1 + Math.floor(random() * 1e6));
    bot.place(gridSpot(i + 1).s, gridSpot(i + 1).d);
    return bot;
  });
  const ends = Array.from({ length: 8 }, () => 0);
  const places = new Set<number>();
  let [near, all] = [0, 0];
  for (let ms = -500; ends.includes(0) && ms < 400_000; ms += DT * 1000) {
    if (!ends[7]) {
      const keys = { ...driver.drive(DT, car) };
      if (ms < 0 || (player === 'new' && Math.floor(ms / 1000) % 5 === 0)) keys.gas = false;
      if (player === 'new') keys.nitro = false;
      car.step(DT, keys, ms);
      if (car.progress >= laps) ends[7] = ms;
    }
    Bot.spread(bots, DT, car);
    bots.forEach((b, i) => {
      b.cruise = ends[i] > 0;
      b.step(DT, ms, car.progress);
      if (!ends[i] && b.progress >= laps) ends[i] = ms;
    });
    if (ends[7] || ms < 8000) continue;
    all++;
    if (bots.some((b) => Math.abs(b.progress - car.progress) * track.span < 40)) near++;
    places.add(1 + bots.filter((b) => b.progress > car.progress).length);
  }
  const others = ends.slice(0, 7).sort((a, b) => a - b);
  return { rank: 1 + others.filter((ms) => ms < ends[7]).length, lead: others[0] / ends[7] - 1, spread: (others[6] - others[0]) / others[0], near: near / all, places: places.size };
}

/** One street of every kind, in turn. */
const STREETS = [0, 3, 6, 8, 13, 9, 1, 14];
/** A row of races in which the others follow the player's form; the first two only find it. */
function season(player: Player, seed: number) {
  let form = FORM.start;
  const races = Array.from({ length: 15 }, (_, n) => {
    const r = race(STREETS[n % STREETS.length], form, player, seed * 100 + n);
    form = nextForm(form, r.rank, 8, r.lead);
    return { ...r, form };
  });
  return { first: races[0], races: races.slice(2) };
}
const mean = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

describe('the computer drivers of one race', () => {
  it('are not all the same: some are quicker and some slower than was asked for', () => {
    const field = fieldOf(0.5, 7, rng(1));
    expect(field).toHaveLength(7);
    expect(new Set(field.map((s) => s.toFixed(3))).size).toBe(7);
    expect(Math.max(...field)).toBeGreaterThan(0.6);
    expect(Math.min(...field)).toBeLessThan(0.3);
    expect(fieldOf(0.5, 7, rng(2))).not.toEqual(field);
  });

  it('come in one after the other, not all within a second', () => {
    for (const map of STREETS) expect(race(map, 0.65, 'good', map + 1).spread).toBeGreaterThan(0.04);
  });
});

describe('the form of a player', () => {
  it('goes up with a win, down with the last place, and stays where it belongs', () => {
    expect(nextForm(0.5, 1, 8)).toBeGreaterThan(0.5);
    expect(nextForm(0.5, 8, 8)).toBeLessThan(0.5);
    expect(nextForm(FORM.max, 1, 8)).toBe(FORM.max);
    expect(nextForm(FORM.min, 8, 8)).toBe(FORM.min);
    expect(nextForm(0.5, 1, 1)).toBe(0.5);
    expect(nextForm(0, 1, 8, 0.1)).toBeGreaterThan(nextForm(0, 1, 8, 0.01) + 0.3);
    expect(nextForm(0.5, 8, 8, -0.1)).toBe(nextForm(0.5, 8, 8));
  });

  it.each(['good', 'fair', 'new'] as const)('gives the %s one races that are open', (player) => {
    const seasons = [1, 2].map((seed) => season(player, seed));
    const races = seasons.flatMap((s) => s.races);
    if (process.env.SHOW) for (const s of seasons) console.log(player, `first ${s.first.rank}`, s.races.map((r) => `${r.rank}/${(r.near * 100).toFixed(0)}/${r.places}`).join(' '), 'form', s.races.at(-1)!.form.toFixed(2), 'mean', mean(s.races.map((r) => r.rank)).toFixed(1), 'near', mean(s.races.map((r) => r.near)).toFixed(2));
    // Neither always first nor always last …
    expect(mean(races.map((r) => r.rank))).toBeGreaterThan(1.3);
    expect(mean(races.map((r) => r.rank))).toBeLessThan(4.5);
    expect(races.some((r) => r.rank === 1)).toBe(true);
    // … and hardly ever alone on the road.
    expect(mean(races.map((r) => r.near))).toBeGreaterThan(0.7);
    expect(mean(races.map((r) => r.places))).toBeGreaterThan(2);
    // The first race of all is no beating.
    expect(seasons.every((s) => s.first.rank <= 5)).toBe(true);
  }, 30_000);
});
