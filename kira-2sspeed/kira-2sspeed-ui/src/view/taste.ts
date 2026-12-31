import type { Who } from '../art/load';

/** Jacket and helmet until they buy others. The jackets have the colours of the models people come as. */
export const OWN: Record<Who, { color: number; helmet: number }> = {
  nam: { color: 0x1c2128, helmet: 0xe9ebee }, nu: { color: 0xc2229f, helmet: 0x1a1b1f }, khoa: { color: 0xf9f7ea, helmet: 0xf0a428 }, akari: { color: 0x45494f, helmet: 0x8c1c22 },
  nem: { color: 0xf0a0ae, helmet: 0xf3e9e2 }, singer: { color: 0xf7f6f9, helmet: 0x4a3f7a }, bather: { color: 0xf9f9f3, helmet: 0x1f5f8f }, model: { color: 0x0a6073, helmet: 0xd98aa0 },
  chair: { color: 0xb0b2b9, helmet: 0x22242a }, red: { color: 0xc81218, helmet: 0x1c1a1c }, japan: { color: 0x726e8f, helmet: 0x7a3fd0 },
};

/** A number that stays with a name. */
function seedOf(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** How tall somebody is, compared with the figure in the file: it stays with a name, in the workshop and on the road, so that no two of a room look like twins. */
export const tallOf = (name: string): number => 0.965 + ((seedOf(name) >>> 12) % 1000) / 1000 * 0.07;
