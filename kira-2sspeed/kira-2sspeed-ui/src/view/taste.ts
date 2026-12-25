import type { Who } from '../art/load';

/** What nobody buys and everybody has: it stays with a name, in the workshop and on the road, so that no two of a room look like twins. */
export interface Taste {
  /** Times the painted skin. */
  skin: readonly [r: number, g: number, b: number];
  hair: number;
  /** What its tips are dyed. */
  tips: number;
  legs: number;
  /** How much of `legs` covers the painted trousers, which have that colour themselves where this is 0. */
  dyed: number;
  top: number;
  /** Compared with the figure in the file. */
  tall: number;
}

const SKIN = [[1, 1, 1], [0.86, 0.80, 0.74], [1.05, 1.04, 1.03], [0.94, 0.90, 0.86], [0.76, 0.68, 0.60]] as const;
/** Hers are browns. */
const HAIR: Record<Who, number[]> = { nam: [0x1a1411, 0x241914, 0x120f0f, 0x4c3324, 0x3a271c], nu: [0x2c1b13, 0x33211a, 0x1d1413, 0x4c3324, 0x3f2a1e] };
/** For each of the colours above. */
const TIPS = [0x5f3826, 0x74502f, 0x5a2430, 0x96683e, 0x8d6038];
/** His cargo trousers; hers are part of the suit. */
const LEGS: Record<Who, [color: number, dyed: number][]> = {
  nam: [[0x3a3d44, 1], [0x5a594f, 0], [0x8b7c62, 1], [0x5a594f, 0], [0x33383a, 1]],
  nu: [[0x232428, 0]],
};
const TOPS: Record<Who, number[]> = {
  nam: [0x24272c, 0xffffff, 0xe9dcc6, 0xffffff, 0xb9c7d6],
  nu: [0x24272c],
};
/** Jacket and helmet until they buy others. */
export const OWN: Record<Who, { color: number; helmet: number }> = { nam: { color: 0x59616b, helmet: 0xe9ebee }, nu: { color: 0xb51520, helmet: 0x1a1b1f } };

/** A number that stays with a name. */
export function seedOf(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function tasteOf(name: string, who: Who): Taste {
  const seed = seedOf(name);
  const pick = <T>(list: readonly T[], shift: number): T => list[(seed >>> shift) % list.length];
  const [legs, dyed] = pick(LEGS[who], 12);
  const hair = pick(HAIR[who], 7);
  return { skin: pick(SKIN, 2), hair, tips: who === 'nu' ? TIPS[HAIR.nu.indexOf(hair)] : hair, legs, dyed, top: pick(TOPS[who], 17), tall: 0.965 + (((seed >>> 22) % 100) / 100) * 0.07 };
}
