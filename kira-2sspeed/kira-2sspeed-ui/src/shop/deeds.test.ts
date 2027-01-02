import { describe, expect, it } from 'vitest';
import { MAPS } from '../sim/maps';
import { TRIALS } from '../sim/trials';
import { PLACES } from '../sim/places';
import { FULL_COINS, honour, STAMP_COINS, stamp, stampsIn, TITLES } from './deeds';
import { loadProfile, saveProfile } from './profile';

const store = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const kept = new Map<string, string>();
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
};

describe('titles', () => {
  it('have names, ids and goals of their own', () => {
    expect(new Set(TITLES.map((t) => t.id)).size).toBe(TITLES.length);
    expect(new Set(TITLES.map((t) => t.name)).size).toBe(TITLES.length);
    for (const t of TITLES) expect([t.goal > 0, t.coins > 0]).toEqual([true, true]);
  });

  it('are none for somebody new, and can all be had', () => {
    const p = loadProfile(null);
    expect(honour(p)).toEqual({ coins: 0, names: [] });
    p.races = 1e6;
    for (const k of Object.keys(p.stats) as (keyof typeof p.stats)[]) p.stats[k] = 1e9;
    for (const { id } of MAPS) p.best[id] = 1;
    MAPS.forEach((_, map) => PLACES[map].forEach((_p, n) => stamp(p, map, n)));
    for (const t of TRIALS) p.trials[t.id] = t.stars[2];
    p.daily.streak = 7;
    p.owned.car = [0, 1, 2, 3, 4, 5];
    honour(p);
    expect(p.titles).toHaveLength(TITLES.length);
  });

  it('pay once', () => {
    const p = loadProfile(null);
    p.races = 1;
    const { coins } = p;
    const first = honour(p);
    expect(first.names).toHaveLength(1);
    expect(p.coins).toBe(coins + first.coins);
    expect(honour(p)).toEqual({ coins: 0, names: [] });
  });
});

describe('stamps', () => {
  it('come once for each place, with more for the whole street', () => {
    const p = loadProfile(null);
    const { coins } = p;
    const all = PLACES[0].length;
    expect(stamp(p, 0, 1)).toBe(STAMP_COINS);
    expect(stamp(p, 0, 1)).toBe(0);
    const rest = [...PLACES[0].keys()].filter((n) => n !== 1);
    const paid = rest.map((n) => stamp(p, 0, n));
    expect(paid).toEqual(rest.map((_, i) => (i === rest.length - 1 ? STAMP_COINS + FULL_COINS : STAMP_COINS)));
    expect(p.coins).toBe(coins + all * STAMP_COINS + FULL_COINS);
    expect(stampsIn(p)).toBe(all);
  });

  it('are no good for a place that is not there', () => {
    const p = loadProfile(null);
    expect([stamp(p, 0, 99), stamp(p, 0, -1)]).toEqual([0, 0]);
    expect(p.stamps).toEqual({});
  });
});

it('keeps numbers, titles and stamps, and throws out what is not one', () => {
  const s = store();
  const p = loadProfile(s);
  p.races = 30;
  p.stats.wins = 12;
  stamp(p, 2, 0);
  honour(p);
  saveProfile(s, p);
  const again = loadProfile(s);
  expect([again.stats, again.titles, again.stamps]).toEqual([p.stats, p.titles, p.stamps]);
  s.setItem('kira-2sspeed:v2', JSON.stringify({ stats: { wins: -3, drift: 'x' }, titles: ['none', 'dua-1', 'dua-1', 4], stamps: { [MAPS[0].id]: [0, 0, 77, 'a'], nowhere: [1] } }));
  const odd = loadProfile(s);
  expect(odd.stats.wins).toBe(0);
  expect(odd.stats.drift).toBe(0);
  expect(odd.titles).toEqual(['dua-1']);
  expect(odd.stamps).toEqual({ [MAPS[0].id]: [0] });
});
