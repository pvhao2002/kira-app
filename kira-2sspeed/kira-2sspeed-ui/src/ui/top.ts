import { getTop, type TopRow } from '../net/api';
import { CARS } from '../shop/catalog';
import { dayOf, streetOf } from '../shop/daily';
import type { Board } from '../sim/modes';
import { courseText, MAPS, SHOWN } from '../sim/maps';
import type { App, Screen } from './app';
import { count, h, raceTime } from './dom';
import { choices, topBar } from './parts';

const BOARDS: { value: Board; label: string }[] = [{ value: 'race', label: 'Nhanh nhất' }, { value: 'drift', label: 'Điểm drift' }, { value: 'rush', label: 'Giờ tan tầm' }];
const EMPTY: Record<Board, string> = {
  race: 'Tuần này chưa ai chạy đường này. Về đích là đứng đầu bảng.',
  drift: 'Tuần này chưa ai drift đường này. Chọn kiểu chơi Điểm drift, về đích là đứng đầu bảng.',
  rush: 'Tuần này chưa ai lách ở đường này. Chọn kiểu chơi Giờ tan tầm, có điểm là đứng đầu bảng.',
};

/** The best of the week on one street after the other. Everyone in it can be raced against. */
export function topPage(app: App, map = streetOf(dayOf(Date.now())), back: () => void = () => app.home(), kind: Board = 'race'): Screen {
  let asked = 0;
  const board = h('div', { class: 'rows', 'aria-live': 'polite' });
  const say = (...words: (string | HTMLElement)[]): void => board.replaceChildren(h('p', { class: 'help' }, words));
  const row = (r: TopRow, i: number): HTMLElement =>
    h('tr', { class: r.own ? 'own' : undefined },
      h('td', {}, i + 1),
      h('th', { scope: 'row' }, r.name, h('small', {}, CARS[r.look[0]]?.name ?? '')),
      h('td', {}, kind === 'race' ? raceTime(r.ms) : `${count(r.points)} điểm`),
      kind !== 'race' ? null : h('td', {}, h('button', { type: 'button', class: 'btn small', 'aria-label': `Đua với ${r.name}`, onclick: () => app.duel(r.run) }, 'Đua')));
  const load = (): void => {
    const mine = ++asked;
    say('Đang tải bảng…');
    getTop(map, app.profile.rider, kind).then(({ rows }) => {
      if (mine !== asked) return;
      if (rows.length) board.replaceChildren(h('table', {}, h('caption', {}, `Bảng tuần ${MAPS[map].name}`), h('tbody', {}, rows.map(row))));
      else say(EMPTY[kind]);
    }, () => {
      if (mine === asked) say('Không nối được máy chủ nên chưa có bảng. ', h('button', { type: 'button', class: 'link', onclick: load }, 'Thử lại'));
    });
  };
  const about = h('p', { class: 'help' });
  const pick = h('select', {
    id: 'street',
    onchange: () => {
      map = Number(pick.value);
      draw();
    },
  }, SHOWN.map((i) => h('option', { value: i, selected: i === map }, MAPS[i].name)));
  const draw = (): void => {
    about.textContent = `Tính ${courseText(MAPS[map], MAPS[map].laps)}, mỗi người lấy lần ${kind === 'race' ? 'nhanh' : 'nhiều điểm'} nhất. Sáng thứ hai làm lại từ đầu.`;
    load();
  };
  draw();
  return {
    el: h('main', { class: 'page top-page' },
      topBar('Bảng tuần', back, h('span')),
      h('section', { class: 'sheet week' }, h('div', { class: 'field' }, h('label', { for: 'street' }, 'Đường'), pick,
          choices('Bảng', BOARDS, kind, (next) => {
            kind = next;
            draw();
          })), about, board)),
    back, focus: pick, leave: () => asked++,
  };
}
