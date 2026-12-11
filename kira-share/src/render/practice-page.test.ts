import { beforeEach, describe, expect, it } from 'vitest';
import { posts } from '../content';
import { buildDeck } from '../practice';
import { KNOWN_KEY, loadIds } from '../storage';
import { practicePage } from './practice-page';

beforeEach(() => localStorage.clear());

const button = (root: HTMLElement, label: string) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement;

describe('practicePage', () => {
  it('flips a card, then counts it as known', () => {
    const root = practicePage().content as HTMLElement;
    const deck = buildDeck(posts, 'all');
    const first = root.querySelector('.flashcard') as HTMLButtonElement;
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(first.textContent).toContain(deck[0]!.phrase);

    first.click();
    const flipped = root.querySelector('.flashcard')!;
    expect(flipped.getAttribute('aria-expanded')).toBe('true');
    expect(flipped.textContent).toContain(deck[0]!.meaning);

    button(root, 'Đã nhớ').click();
    expect(loadIds(KNOWN_KEY)).toEqual([deck[0]!.id]);
    expect(root.querySelector('.progress-row label')?.textContent).toBe(`Đã nhớ 1/${deck.length} thẻ`);
    expect(root.querySelector('.flashcard')?.textContent).toContain(deck[1]!.phrase);
  });

  it('keeps keyboard focus on the control that was used', () => {
    const root = practicePage().content as HTMLElement;
    document.body.append(root);
    try {
      (root.querySelector('.flashcard') as HTMLButtonElement).focus();
      (root.querySelector('.flashcard') as HTMLButtonElement).click();
      expect(document.activeElement).toBe(root.querySelector('.flashcard'));
      button(root, 'Đã nhớ').focus();
      button(root, 'Đã nhớ').click();
      expect(document.activeElement).toBe(button(root, 'Đã nhớ'));
    } finally {
      root.remove();
    }
  });

  it('moves focus to the main control when the view changes (card ↔ all done)', () => {
    const root = practicePage().content as HTMLElement;
    document.body.append(root);
    try {
      button(root, 'Câu nói nhanh').click();
      const count = buildDeck(posts, 'phrase').length;
      for (let i = 0; i < count; i++) {
        button(root, 'Đã nhớ').focus();
        button(root, 'Đã nhớ').click();
      }
      expect(document.activeElement).toBe(button(root, 'Học lại'));
      button(root, 'Học lại').click();
      expect(document.activeElement).toBe(root.querySelector('.flashcard'));
    } finally {
      root.remove();
    }
  });

  it('keeps "not yet" cards in the deck', () => {
    const root = practicePage().content as HTMLElement;
    button(root, 'Chưa nhớ').click();
    expect(loadIds(KNOWN_KEY)).toEqual([]);
  });

  it('switches deck and celebrates when everything is known, then restarts', () => {
    const root = practicePage().content as HTMLElement;
    button(root, 'Câu nói nhanh').click();
    const phrases = buildDeck(posts, 'phrase');
    for (let i = 0; i < phrases.length; i++) button(root, 'Đã nhớ').click();
    expect(root.textContent).toContain(`Bạn đã nhớ hết ${phrases.length} thẻ`);

    button(root, 'Học lại').click();
    expect(loadIds(KNOWN_KEY)).toEqual([]);
    expect(root.querySelector('.flashcard')).not.toBeNull();
  });
});
