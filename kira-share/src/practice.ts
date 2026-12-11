import type { EnglishItem, Post } from './types';

export type DeckFilter = 'all' | EnglishItem['kind'];

export function buildDeck(posts: readonly Post[], filter: DeckFilter): EnglishItem[] {
  return posts.filter(
    (p): p is EnglishItem => p.category === 'tieng-anh' && (filter === 'all' || p.kind === filter),
  );
}

/**
 * The next card still to learn, going round the deck from just after `afterId`
 * (or from the start). Undefined once every card is known.
 */
export function nextCard(deck: readonly EnglishItem[], known: ReadonlySet<string>, afterId?: string): EnglishItem | undefined {
  const start = afterId ? deck.findIndex((c) => c.id === afterId) + 1 : 0;
  for (let i = 0; i < deck.length; i++) {
    const card = deck[(start + i) % deck.length];
    if (card && !known.has(card.id)) return card;
  }
  return undefined;
}

/** A random post id, never `excludeId` when there is another choice. */
export function randomPostId(posts: readonly Post[], excludeId?: string, random: () => number = Math.random): string | undefined {
  const pool = posts.length > 1 ? posts.filter((p) => p.id !== excludeId) : posts;
  return pool[Math.floor(random() * pool.length)]?.id;
}
