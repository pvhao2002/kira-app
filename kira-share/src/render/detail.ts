import { KIND_LABEL, LEVEL_LABEL, TOPIC_LABEL } from '../content';
import { h } from '../dom';
import { SOLVED_KEY } from '../storage';
import type { EnglishItem, JavaProblem, Post, Recipe, Tip } from '../types';
import { cookModeButton, flash, idToggle, printButton } from './actions';
import { stepWithTimers } from './timer';

/** Short facts shown on cards and under a post's title. */
export function metaItems(post: Post): string[] {
  switch (post.category) {
    case 'nau-an':
      return [`⏱ ${post.minutes} phút`, `🍽 ${post.servings} người`, LEVEL_LABEL[post.level]];
    case 'tieng-anh':
      return [KIND_LABEL[post.kind]];
    case 'meo-vat':
      return [TOPIC_LABEL[post.topic], `${post.steps.length} bước`];
    case 'java':
      return [LEVEL_LABEL[post.level], post.complexity.split(',')[0] ?? ''];
  }
}

function section(title: string, ...body: (Node | null)[]): HTMLElement {
  return h('section', { class: 'block' }, h('h2', {}, title), ...body);
}

function recipeBody(r: Recipe): Node[] {
  const ingredients = h(
    'ul',
    { class: 'checklist' },
    r.ingredients.map((item, i) =>
      h('li', {}, h('label', {}, h('input', { type: 'checkbox', id: `ing-${i}` }), h('span', {}, item))),
    ),
  );
  return [
    h('div', { class: 'tools no-print' }, cookModeButton(), printButton()),
    section('Nguyên liệu', h('p', { class: 'muted small' }, 'Đánh dấu những gì bạn đã chuẩn bị.'), ingredients),
    section(
      'Cách làm',
      h('p', { class: 'muted small no-print' }, 'Bấm vào ⏱ để hẹn giờ ngay trong bước nấu.'),
      h('ol', { class: 'steps' }, r.steps.map((s) => h('li', {}, stepWithTimers(s)))),
    ),
    r.tips?.length ? section('Bí quyết', h('ul', { class: 'bullets' }, r.tips.map((t) => h('li', {}, t)))) : null,
  ].filter((n): n is HTMLElement => n !== null);
}

function speakButton(text: string): HTMLElement | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  return h(
    'button',
    {
      class: 'btn ghost',
      type: 'button',
      'aria-label': `Nghe phát âm: ${text}`,
      onClick: () => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'en-US';
        utterance.rate = 0.9;
        speechSynthesis.cancel();
        speechSynthesis.speak(utterance);
      },
    },
    '🔊 Nghe',
  );
}

function englishBody(e: EnglishItem): Node[] {
  return [
    h(
      'div',
      { class: 'phrase-card' },
      h('p', { class: 'phrase', lang: 'en' }, e.phrase),
      h('p', { class: 'gloss' }, e.title),
      speakButton(e.phrase),
    ),
    section('Nghĩa', h('p', {}, e.meaning)),
    section('Khi nào dùng', h('p', {}, e.usage)),
    section(
      'Ví dụ',
      h(
        'ul',
        { class: 'examples' },
        e.examples.map((ex) =>
          h('li', {}, h('p', { class: 'en', lang: 'en' }, ex.en, ' ', speakButton(ex.en)), h('p', { class: 'vi' }, ex.vi)),
        ),
      ),
    ),
  ];
}

function tipBody(t: Tip): Node[] {
  return [
    section('Làm thế nào', h('ol', { class: 'steps' }, t.steps.map((s) => h('li', {}, s)))),
    t.note ? h('aside', { class: 'note', role: 'note' }, h('strong', {}, 'Lưu ý: '), t.note) : null,
  ].filter((n): n is HTMLElement => n !== null);
}

function copyButton(text: string): HTMLElement {
  const label = 'Sao chép';
  const button = h('button', { class: 'btn ghost copy', type: 'button' }, label);
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      flash(button, 'Đã chép ✓', label);
    } catch {
      flash(button, 'Không chép được', label);
    }
  });
  return button;
}

function javaBody(j: JavaProblem): Node[] {
  const samples = h(
    'div',
    { class: 'samples' },
    j.samples.map((s, i) =>
      h(
        'div',
        { class: 'sample' },
        h('p', { class: 'sample-label' }, `Ví dụ ${i + 1}`),
        h('pre', {}, h('code', {}, `Input:  ${s.input}\nOutput: ${s.output.replace(/\n/g, '\n        ')}`)),
      ),
    ),
  );
  return [
    section('Đề bài', h('p', {}, j.problem), samples),
    h('details', { class: 'reveal' }, h('summary', {}, '💡 Gợi ý'), h('p', {}, j.hint)),
    h(
      'details',
      { class: 'reveal' },
      h('summary', {}, '✅ Xem lời giải'),
      h('h3', {}, 'Ý tưởng'),
      h('p', {}, j.approach),
      h(
        'div',
        { class: 'code' },
        h('div', { class: 'code-bar' }, h('span', {}, 'Main.java'), copyButton(j.code)),
        h('pre', {}, h('code', { class: 'language-java' }, j.code)),
      ),
      h('p', { class: 'complexity' }, h('strong', {}, 'Độ phức tạp: '), j.complexity),
    ),
    h(
      'div',
      { class: 'tools' },
      idToggle(SOLVED_KEY, j.id, { on: '✓ Đã giải', off: 'Đánh dấu đã giải' }),
      h('span', { class: 'muted small' }, 'Tự giải xong rồi mới mở lời giải nhé!'),
    ),
  ];
}

export function postBody(post: Post): Node[] {
  switch (post.category) {
    case 'nau-an':
      return recipeBody(post);
    case 'tieng-anh':
      return englishBody(post);
    case 'meo-vat':
      return tipBody(post);
    case 'java':
      return javaBody(post);
  }
}
