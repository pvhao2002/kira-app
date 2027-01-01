import { better, starsOf, TRIALS } from '../sim/trials';
import type { Profile } from './profile';

/** For each star, once. */
export const STAR_COINS = 40;

export const starsAt = (p: Pick<Profile, 'trials'>, n: number): number => starsOf(TRIALS[n], p.trials[TRIALS[n].id] ?? 0);
export const starsIn = (p: Pick<Profile, 'trials'>): number => TRIALS.reduce((sum, _, n) => sum + starsAt(p, n), 0);

/** Writes down what somebody has reached in a trial, and pays for the stars that are new. */
export function solve(p: Pick<Profile, 'trials' | 'coins'>, n: number, value: number): { stars: number; coins: number; best: boolean } {
  const trial = TRIALS[n];
  const had = starsAt(p, n);
  const stars = starsOf(trial, value);
  const best = better(trial, value, p.trials[trial.id] ?? 0);
  if (best) p.trials[trial.id] = value;
  const coins = Math.max(0, stars - had) * STAR_COINS;
  p.coins += coins;
  return { stars, coins, best };
}
