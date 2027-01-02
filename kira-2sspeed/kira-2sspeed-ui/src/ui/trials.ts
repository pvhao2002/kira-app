import { starsAt, starsIn, STAR_COINS } from '../shop/stars';
import { MAPS } from '../sim/maps';
import { ALL_STARS, TRIALS, type Task, type Trial } from '../sim/trials';
import type { App, Screen } from './app';
import { count, h, icon } from './dom';
import { coins, photo, topBar } from './parts';

const WHAT: Record<Task, (t: Trial) => string> = {
  gates: (t) => `Chui qua ${t.stars[2]} cổng, trái phải liên tục`,
  drift: (t) => `Gom điểm drift trong ${t.seconds} giây, đụng tường là mất chuỗi`,
  pass: (t) => `Xuất phát sau cùng, vượt ${t.stars[2]} xe trong ${t.reach} m`,
  pho: (t) => `Bưng tô phở ${t.reach} m trong ${t.seconds} giây. Đụng hay drift là đổ`,
  camera: (t) => `Chạy ${t.reach} m, qua máy đo nhanh hết cỡ. Có sẵn một bình N2O, canh lúc mà xả`,
  rush: (t) => `Lách sát xe khác trong ${t.seconds} giây. Tông là hết lượt`,
  sprint: (t) => `Chạy ${t.reach} m nhanh nhất có thể`,
};

/** What somebody has reached, in words. */
export function valueText({ task, stars }: Trial, value: number): string {
  if (value <= 0) return task === 'sprint' || task === 'pho' || task === 'camera' ? 'Chưa tới nơi' : task === 'pass' ? 'Chưa vượt được xe nào' : task === 'gates' ? 'Chưa qua cổng nào' : '0 điểm';
  const n = task === 'sprint' ? value.toFixed(1).replace('.', ',') : count(Math.floor(value));
  return { gates: `${n}/${stars[2]} cổng`, drift: `${n} điểm`, rush: `${n} điểm`, pass: `Vượt ${n}/${stars[2]} xe`, pho: `Còn ${n}% nước`, camera: `${n} km/h`, sprint: `${n} giây` }[task];
}

const row = (n: number): HTMLElement =>
  h('p', { class: 'stars', role: 'img', 'aria-label': `${n} trên 3 sao` }, [1, 2, 3].map((i) => {
    const star = icon('star');
    star.classList.toggle('on', i <= n);
    return star;
  }));

const goalText = (t: Trial, n: number): string => {
  const goal = t.task === 'sprint' ? `${String(t.stars[n]).replace('.', ',')} giây` : valueText(t, t.stars[n]);
  return `${goal[0].toLowerCase()}${goal.slice(1)}`;
};

/** All trials, each with the stars it has given so far. */
export function trialsPage(app: App, at = 0): Screen {
  const { profile } = app;
  const cards = TRIALS.map((t, n) => {
    const best = profile.trials[t.id] ?? 0;
    return h('button', { type: 'button', class: 'day trial', onclick: () => app.trial(n) },
      h('span', { class: 'photo' }, photo(t.map)),
      row(starsAt(profile, n)),
      h('b', {}, t.name),
      h('span', {}, WHAT[t.task](t)),
      h('small', {}, best > 0 ? `${MAPS[t.map].name}. Cao nhất: ${goalText({ ...t, stars: [best, best, t.stars[2]] }, 0)}` : MAPS[t.map].name));
  });
  const first = TRIALS.findIndex((_, n) => starsAt(profile, n) === 0);
  return {
    el: h('main', { class: 'page calendar trials' },
      topBar('Thử thách', () => app.home(), h('p', { class: 'coins' }, h('b', {}, `${starsIn(profile)}/${ALL_STARS}`), ' sao'), coins(app)),
      h('div', { class: 'days' }, cards)),
    mode: 'room', back: () => app.home(), focus: cards[at || Math.max(0, first)],
  };
}

export interface Outcome {
  value: number;
  stars: number;
  coins: number;
  best: boolean;
  /** Lines about it, the most important first. */
  news: string[];
}

/** After one of them. */
export function trialPage(app: App, n: number, { value, stars, coins: paid, best, news }: Outcome): Screen {
  const trial = TRIALS[n];
  const again = (): void => app.trial(n, true);
  const next = n + 1 < TRIALS.length ? () => app.trial(n + 1) : null;
  const redo = h('button', { type: 'button', class: stars === 3 && next ? 'btn' : 'btn go', onclick: again }, 'Làm lại');
  const on = next && h('button', { type: 'button', class: stars === 3 ? 'btn go' : 'btn', onclick: next }, 'Màn kế');
  return {
    el: h('main', { class: 'page result tried' },
      h('section', { class: 'sign board' },
        h('h1', {}, ['Chưa được sao nào', 'Một sao', 'Hai sao', 'Ba sao, trọn vẹn!'][stars]),
        row(stars),
        h('p', { class: 'reached' }, valueText(trial, value)),
        h('p', {}, trial.name)),
      h('div', { class: 'sheet pay' },
        news.map((line) => h('p', { class: 'record' }, line)),
        best && !paid ? h('p', { class: 'record' }, 'Lần tốt nhất của bạn') : null,
        stars < 3 ? h('p', { class: 'help' }, `${['Một', 'Hai', 'Ba'][stars]} sao: ${goalText(trial, stars)}`) : null,
        paid ? h('p', { class: 'coins' }, h('b', {}, `+${count(paid)}`), ' xu') : null,
        h('p', { class: 'help' }, paid ? `Trong ví có ${count(app.profile.coins)} xu` : `Mỗi sao mới được ${STAR_COINS} xu`),
        h('div', { class: 'row ways' }, h('button', { type: 'button', class: 'btn', onclick: () => app.show(trialsPage(app, n)) }, 'Danh sách'), redo, on))),
    mode: 'menu', focus: stars === 3 && on ? on : redo, back: () => app.show(trialsPage(app, n)),
  };
}

