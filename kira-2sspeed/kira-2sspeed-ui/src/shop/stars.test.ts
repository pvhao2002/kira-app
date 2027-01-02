import { describe, expect, it } from 'vitest';
import { TRIALS } from '../sim/trials';
import { loadProfile, saveProfile } from './profile';
import { solve, STAR_COINS, starsAt, starsIn } from './stars';

describe('the stars of the trials', () => {
  it('are paid once each, and the best go is kept', () => {
    const p = loadProfile(null);
    const before = p.coins;
    const gates = TRIALS.findIndex((t) => t.task === 'gates');
    const [one, two, three] = TRIALS[gates].stars;
    expect(solve(p, gates, one - 1)).toEqual({ stars: 0, coins: 0, best: true });
    expect(solve(p, gates, two)).toEqual({ stars: 2, coins: 2 * STAR_COINS, best: true });
    expect(solve(p, gates, one)).toEqual({ stars: 1, coins: 0, best: false });
    expect(solve(p, gates, three)).toEqual({ stars: 3, coins: STAR_COINS, best: true });
    expect([starsAt(p, gates), starsIn(p), p.coins - before]).toEqual([3, 3, 3 * STAR_COINS]);
  });

  it('count seconds the other way round', () => {
    const p = loadProfile(null);
    const sprint = TRIALS.findIndex((t) => t.task === 'sprint');
    const [one, , three] = TRIALS[sprint].stars;
    expect(solve(p, sprint, 0)).toEqual({ stars: 0, coins: 0, best: false });
    expect(solve(p, sprint, one)).toMatchObject({ stars: 1, best: true });
    expect(solve(p, sprint, three)).toMatchObject({ stars: 3, best: true });
    expect(solve(p, sprint, one)).toMatchObject({ best: false });
  });

  it('are still there after a reload, and nothing else is', () => {
    let kept = '';
    const store = { getItem: () => kept, setItem: (_: string, v: string) => void (kept = v) };
    const p = loadProfile(null);
    solve(p, 0, TRIALS[0].stars[2]);
    Object.assign(p.trials, { gone: 5, [TRIALS[1].id]: -3 });
    saveProfile(store, p);
    expect(loadProfile(store).trials).toEqual({ [TRIALS[0].id]: TRIALS[0].stars[2] });
  });
});
