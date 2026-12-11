import type { EnglishItem } from './types';

export interface Question {
  answer: EnglishItem;
  /** The answer plus distractors, in random order. */
  options: EnglishItem[];
}

/** Fisher–Yates on a copy. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/**
 * A round of up to `count` questions: each asks for the English phrase of a Vietnamese meaning,
 * with up to 3 distractors from the rest of the deck. Every answer appears at most once.
 */
export function makeRound(deck: readonly EnglishItem[], count: number, random: () => number = Math.random): Question[] {
  return shuffle(deck, random)
    .slice(0, count)
    .map((answer) => {
      const distractors = shuffle(
        deck.filter((c) => c.id !== answer.id),
        random,
      ).slice(0, 3);
      return { answer, options: shuffle([answer, ...distractors], random) };
    });
}
