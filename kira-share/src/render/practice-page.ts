import { KIND_LABEL, posts } from '../content';
import { h } from '../dom';
import { buildDeck, nextCard, type DeckFilter } from '../practice';
import { href } from '../router';
import { KNOWN_KEY, loadIds, setId } from '../storage';
import type { EnglishItem } from '../types';
import type { Page } from './pages';

const FILTERS: { id: DeckFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'idiom', label: KIND_LABEL.idiom },
  { id: 'phrase', label: KIND_LABEL.phrase },
];

/** Flashcards for the English section; what you know is kept in localStorage. */
export function practicePage(): Page {
  let filter: DeckFilter = 'all';
  let card: EnglishItem | undefined;
  let flipped = false;

  const filterBar = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Chọn bộ thẻ' });
  const progressLabel = h('label', { for: 'practice-progress' });
  const progress = h('progress', { id: 'practice-progress' });
  const stage = h('div', { class: 'flash-stage', 'aria-live': 'polite' });

  const deck = () => buildDeck(posts, filter);
  const known = () => new Set(loadIds(KNOWN_KEY));

  const advance = (fromId?: string) => {
    card = nextCard(deck(), known(), fromId);
    flipped = false;
    render();
  };

  const answer = (remembered: boolean) => {
    if (!card) return;
    setId(KNOWN_KEY, card.id, remembered);
    advance(card.id);
  };

  const restart = () => {
    for (const c of deck()) setId(KNOWN_KEY, c.id, false);
    advance();
  };

  /** Re-renders, then puts keyboard focus back on the control that had it (they are rebuilt). */
  function render(): void {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset.key;
    draw();
    if (!focusKey) return;
    // The view may have changed (card ↔ "all done"): fall back to its main control.
    const target =
      content.querySelector<HTMLElement>(`[data-key="${focusKey}"]`) ??
      content.querySelector<HTMLElement>('[data-key="card"], [data-key="restart"]');
    target?.focus();
  }

  function draw(): void {
    const cards = deck();
    const knownIds = known();
    const done = cards.filter((c) => knownIds.has(c.id)).length;

    filterBar.replaceChildren(
      ...FILTERS.map((f) =>
        h(
          'button',
          {
            type: 'button',
            class: 'seg',
            'data-key': `filter-${f.id}`,
            'aria-pressed': String(f.id === filter),
            onClick: () => {
              filter = f.id;
              advance();
            },
          },
          f.label,
        ),
      ),
    );
    progressLabel.textContent = `Đã nhớ ${done}/${cards.length} thẻ`;
    progress.max = cards.length;
    progress.value = done;

    if (!card) {
      stage.replaceChildren(
        h(
          'div',
          { class: 'flash-done' },
          h('p', { class: 'flash-big' }, '🎉'),
          h('h2', {}, `Bạn đã nhớ hết ${cards.length} thẻ!`),
          h('p', { class: 'muted' }, 'Quay lại sau vài ngày để ôn, hoặc học lại từ đầu ngay.'),
          h('button', { class: 'btn', type: 'button', 'data-key': 'restart', onClick: restart }, '↺ Học lại bộ này'),
        ),
      );
      return;
    }

    const current = card;
    const face = flipped
      ? h(
          'div',
          { class: 'flash-back' },
          h('p', { class: 'gloss' }, current.title),
          h('p', {}, current.meaning),
          current.examples[0]
            ? h(
                'p',
                { class: 'flash-example' },
                h('span', { lang: 'en' }, current.examples[0].en),
                h('br'),
                h('span', { class: 'muted' }, current.examples[0].vi),
              )
            : null,
        )
      : h('p', { class: 'muted small' }, 'Bấm vào thẻ để xem nghĩa');

    stage.replaceChildren(
      h(
        'button',
        {
          type: 'button',
          class: `flashcard${flipped ? ' flipped' : ''}`,
          'data-key': 'card',
          'aria-expanded': String(flipped),
          onClick: () => {
            flipped = !flipped;
            render();
          },
        },
        h('span', { class: 'flash-kind' }, KIND_LABEL[current.kind]),
        h('span', { class: 'phrase', lang: 'en' }, current.phrase),
        face,
      ),
      h(
        'div',
        { class: 'flash-actions' },
        h('button', { class: 'btn ghost', type: 'button', 'data-key': 'again', onClick: () => answer(false) }, '↻ Chưa nhớ'),
        h('button', { class: 'btn', type: 'button', 'data-key': 'known', onClick: () => answer(true) }, '✓ Đã nhớ'),
      ),
      h('p', { class: 'small' }, h('a', { href: href({ name: 'post', id: current.id }) }, 'Xem bài đầy đủ →')),
    );
  }

  const content = h(
    'div',
    { class: 'stack practice' },
    h(
      'header',
      { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'Tiếng Anh'),
      h('h1', {}, 'Luyện flashcard'),
      h('p', { class: 'lede' }, 'Đọc câu tiếng Anh, đoán nghĩa, rồi lật thẻ. Thẻ “đã nhớ” sẽ không hiện lại.'),
      h('p', { class: 'small' }, h('a', { href: href({ name: 'quiz' }) }, 'Muốn thử sức? Làm bài trắc nghiệm →')),
    ),
    filterBar,
    h('div', { class: 'progress-row' }, progressLabel, progress),
    stage,
  );
  advance();

  return { title: 'Luyện flashcard — Kira Share', accent: 'tieng-anh', content };
}
