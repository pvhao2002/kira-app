import { describe, expect, it } from 'vitest';
import { posts } from './content';
import { buildDeck } from './practice';
import { makeRound, shuffle } from './quiz';

/** Deterministic pseudo-random numbers for repeatable tests. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

describe('shuffle', () => {
  it('keeps every item exactly once and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const out = shuffle(input, seeded(7));
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('makeRound', () => {
  const deck = buildDeck(posts, 'all');

  it('asks distinct questions, each with 4 distinct options containing the answer', () => {
    const round = makeRound(deck, 10, seeded(42));
    expect(round).toHaveLength(10);
    expect(new Set(round.map((q) => q.answer.id)).size).toBe(10);
    for (const q of round) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options.map((o) => o.id)).size).toBe(4);
      expect(q.options.map((o) => o.id)).toContain(q.answer.id);
    }
  });

  it('does not always put the answer first', () => {
    const positions = makeRound(deck, 10, seeded(3)).map((q) => q.options.indexOf(q.answer));
    expect(new Set(positions).size).toBeGreaterThan(1);
  });

  it('copes with small decks', () => {
    const tiny = deck.slice(0, 2);
    const round = makeRound(tiny, 10, seeded(1));
    expect(round).toHaveLength(2);
    expect(round.every((q) => q.options.length === 2)).toBe(true);
    expect(makeRound([], 10)).toEqual([]);
  });
});
