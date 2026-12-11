import { posts } from '../content';
import { h } from '../dom';
import { buildDeck } from '../practice';
import { makeRound, type Question } from '../quiz';
import { href } from '../router';
import type { Page } from './pages';

export const ROUND_SIZE = 10;

/** Multiple choice: read a Vietnamese meaning, pick the English phrase. Nothing is stored. */
export function quizPage(random: () => number = Math.random): Page {
  let round: Question[] = [];
  let index = 0;
  let score = 0;
  let picked: string | undefined;

  const counter = h('p', { class: 'muted small' });
  const stage = h('div', { class: 'quiz-stage' });
  const feedback = h('p', { class: 'quiz-feedback', role: 'status' });

  const start = () => {
    round = makeRound(buildDeck(posts, 'all'), ROUND_SIZE, random);
    index = 0;
    score = 0;
    picked = undefined;
    draw();
    stage.querySelector<HTMLElement>('.quiz-option')?.focus();
  };

  const choose = (id: string) => {
    const q = round[index];
    if (!q || picked) return;
    picked = id;
    const right = id === q.answer.id;
    if (right) score++;
    feedback.textContent = right ? '✓ Chính xác!' : `✗ Chưa đúng — đáp án là “${q.answer.phrase}”.`;
    draw();
    stage.querySelector<HTMLElement>('[data-next]')?.focus();
  };

  const next = () => {
    index++;
    picked = undefined;
    feedback.textContent = index < round.length ? '' : `Hết lượt: bạn đúng ${score}/${round.length} câu.`;
    draw();
    stage.querySelector<HTMLElement>('.quiz-option, [data-again]')?.focus();
  };

  function draw(): void {
    const q = round[index];
    if (!q) {
      counter.textContent = '';
      stage.replaceChildren(
        h(
          'div',
          { class: 'flash-done' },
          h('p', { class: 'flash-big' }, score === round.length ? '🏆' : '📘'),
          h('h2', {}, `Bạn đúng ${score}/${round.length} câu`),
          h('p', { class: 'muted' }, score === round.length ? 'Tuyệt đối! Thử lại để gặp câu khác nhé.' : 'Xem lại các thẻ chưa nhớ ở phần flashcard rồi thử lại.'),
          h('button', { class: 'btn', type: 'button', 'data-again': '', onClick: start }, '↺ Chơi lượt mới'),
        ),
      );
      return;
    }

    counter.textContent = `Câu ${index + 1}/${round.length} · Đúng ${score}`;
    stage.replaceChildren(
      h('p', { class: 'quiz-prompt' }, h('span', { class: 'flash-kind' }, 'Câu tiếng Anh nào có nghĩa là'), h('strong', {}, `“${q.answer.title}”`)),
      h(
        'div',
        { class: 'quiz-options', role: 'group', 'aria-label': 'Các lựa chọn' },
        q.options.map((o) => {
          const state = !picked ? '' : o.id === q.answer.id ? ' right' : o.id === picked ? ' wrong' : '';
          return h(
            'button',
            {
              type: 'button',
              class: `quiz-option${state}`,
              lang: 'en',
              disabled: Boolean(picked),
              'aria-describedby': picked && o.id === q.answer.id ? 'quiz-feedback' : undefined,
              onClick: () => choose(o.id),
            },
            o.phrase,
          );
        }),
      ),
      ...(picked
        ? [
            h(
              'div',
              { class: 'quiz-after' },
              h('p', {}, q.answer.meaning),
              h('p', { class: 'small' }, h('a', { href: href({ name: 'post', id: q.answer.id }) }, 'Xem ví dụ →')),
              h('button', { class: 'btn', type: 'button', 'data-next': '', onClick: next }, index + 1 < round.length ? 'Câu tiếp →' : 'Xem kết quả'),
            ),
          ]
        : []),
    );
  }

  feedback.id = 'quiz-feedback';
  start();

  return {
    title: 'Trắc nghiệm tiếng Anh — Kira Share',
    accent: 'tieng-anh',
    content: h(
      'div',
      { class: 'stack practice' },
      h(
        'header',
        { class: 'page-head' },
        h('p', { class: 'eyebrow' }, 'Tiếng Anh'),
        h('h1', {}, 'Trắc nghiệm'),
        h('p', { class: 'lede' }, `${ROUND_SIZE} câu mỗi lượt: đọc nghĩa tiếng Việt, chọn câu tiếng Anh đúng.`),
        h('p', { class: 'small' }, h('a', { href: href({ name: 'practice' }) }, '← Quay lại flashcard')),
      ),
      counter,
      stage,
      feedback,
    ),
  };
}
