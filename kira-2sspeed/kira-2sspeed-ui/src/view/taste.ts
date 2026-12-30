import type { Who } from '../art/load';

/** Jacket and helmet until they buy others. The jackets have the colours of the models people come as. */
export const OWN: Record<Who, { color: number; helmet: number }> = {
  nam: { color: 0x1c2128, helmet: 0xe9ebee }, nu: { color: 0xc2229f, helmet: 0x1a1b1f }, khoa: { color: 0xf9f7ea, helmet: 0xf0a428 }, akari: { color: 0x45494f, helmet: 0x8c1c22 },
};

/** A number that stays with a name. */
function seedOf(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** How tall somebody is, compared with the figure in the file: it stays with a name, in the workshop and on the road, so that no two of a room look like twins. */
export const tallOf = (name: string): number => 0.965 + ((seedOf(name) >>> 12) % 1000) / 1000 * 0.07;
