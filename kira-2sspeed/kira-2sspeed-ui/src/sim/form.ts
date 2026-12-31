import { clamp } from './math';

/** How good the computer drivers are for somebody who has never raced, and the ends of the scale. `SKILLS` lies on the same one. */
export const FORM: { readonly start: number; readonly min: number; readonly max: number } = { start: -0.55, min: -1.1, max: 1.3 };

/** The quickest and the slowest of a field, compared with what was asked for. */
const BEST = 0.2;
const WORST = -0.6;

/** One skill for each computer driver of a race, in no order: a field has its stars and its stragglers. */
export function fieldOf(skill: number, n: number, random: () => number): number[] {
  const field = Array.from({ length: n }, (_, i) => skill + (n > 1 ? BEST + ((WORST - BEST) * i) / (n - 1) : 0));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [field[i], field[j]] = [field[j], field[i]];
  }
  return field;
}

/** From the first place to the last of eight: who wins gets better company, who comes second stays with the same. */
const STEPS = [0.2, 0.04, -0.03, -0.09, -0.15, -0.21, -0.27, -0.33];

/** A win far ahead of the second says that the others were much too slow: this much more for every hundredth of the time. */
const LEAD = 0.04;
const MOST = 0.6;

/** What the next race should be like after the place in this one. `lead`: how far ahead of the second, as a share of the own time. */
export const nextForm = (form: number, rank: number, field: number, lead = 0): number =>
  field < 2 ? form : clamp(form + STEPS[Math.round(((rank - 1) / (field - 1)) * (STEPS.length - 1))] + (rank === 1 ? Math.min(MOST, lead * 100 * LEAD) : 0), FORM.min, FORM.max);
