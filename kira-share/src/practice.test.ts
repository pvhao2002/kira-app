import { describe, expect, it } from 'vitest';
import { posts } from './content';
import { buildDeck, nextCard, randomPostId } from './practice';

describe('buildDeck', () => {
  it('keeps only English items of the chosen kind', () => {
    const all = buildDeck(posts, 'all');
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((c) => c.category === 'tieng-anh')).toBe(true);
    const idioms = buildDeck(posts, 'idiom');
    const phrases = buildDeck(posts, 'phrase');
    expect(idioms.every((c) => c.kind === 'idiom')).toBe(true);
    expect(idioms.length + phrases.length).toBe(all.length);
  });
});

describe('nextCard', () => {
  const deck = buildDeck(posts, 'all').slice(0, 4);
  const [a, b, c, d] = deck.map((x) => x.id);

  it('starts at the first unknown card', () => {
    expect(nextCard(deck, new Set())?.id).toBe(a);
    expect(nextCard(deck, new Set([a!]))?.id).toBe(b);
  });

  it('moves on from the current card and wraps around', () => {
    expect(nextCard(deck, new Set(), b)?.id).toBe(c);
    expect(nextCard(deck, new Set([a!]), d)?.id).toBe(b);
  });

  it('shows the same card again when it is the only one left', () => {
    expect(nextCard(deck, new Set([a!, b!, d!]), c)?.id).toBe(c);
  });

  it('is done when everything is known, or the deck is empty', () => {
    expect(nextCard(deck, new Set([a!, b!, c!, d!]))).toBeUndefined();
    expect(nextCard([], new Set())).toBeUndefined();
  });
});

describe('randomPostId', () => {
  it('picks by the random value and skips the excluded id', () => {
    const three = posts.slice(0, 3);
    expect(randomPostId(three, undefined, () => 0)).toBe(three[0]!.id);
    expect(randomPostId(three, three[0]!.id, () => 0)).toBe(three[1]!.id);
    expect(randomPostId(three, undefined, () => 0.999)).toBe(three[2]!.id);
  });

  it('handles tiny lists', () => {
    expect(randomPostId([], 'x')).toBeUndefined();
    expect(randomPostId(posts.slice(0, 1), posts[0]!.id)).toBe(posts[0]!.id);
  });
});
