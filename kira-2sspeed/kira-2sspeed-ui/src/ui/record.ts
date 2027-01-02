import { ALL_STAMPS, FULL_COINS, STAMP_COINS, stampsIn, titleOf, TITLES } from '../shop/deeds';
import { MAPS, SHOWN } from '../sim/maps';
import { ALL_MEDALS, medalsIn } from '../sim/medals';
import { PLACES } from '../sim/places';
import type { App, Screen } from './app';
import { count, h, icon } from './dom';
import { coins, stones, topBar } from './parts';

const km = (metres: number): string => `${(metres / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;

/** What this player has done so far, and the titles there are for it. */
export function recordPage(app: App): Screen {
  const { profile: p } = app;
  const { stats } = p;
  const facts: [string, string][] = [
    ['Trận đã chạy', count(p.races)], ['Về nhất', count(stats.wins)], ['Quãng đường đua', km(stats.metres)], ['Huy chương', `${medalsIn(p.best)}/${ALL_MEDALS}`],
    ['Drift', `${count(Math.round(stats.drift))} giây`], ['Xả N2O', `${count(stats.nitros)} lần`], ['Khách đã chở', count(stats.rides)], ['Món đã giao', count(stats.meals)],
    ['Tiền chạy xe', `${count(stats.fares)} xu`], ['Thắng thách đấu', count(stats.duels)],
  ];
  const book = h('button', { type: 'button', class: 'btn go', onclick: () => app.show(notebookPage(app)) }, icon('pin'), `Sổ tay phố phường ${stampsIn(p)}/${ALL_STAMPS}`);
  const mine = TITLES.filter(({ id }) => p.titles.includes(id));
  const open = TITLES.filter((t) => !mine.includes(t));
  return {
    el: h('main', { class: 'page today record-page' },
      topBar('Hồ sơ', () => app.home(), coins(app)),
      h('section', { class: 'sign facts' },
        h('h2', {}, p.name), h('p', {}, titleOf(p) ?? 'Chưa có danh hiệu'),
        h('dl', {}, facts.map(([what, much]) => h('div', {}, h('dt', {}, what), h('dd', {}, much)))),
        book),
      h('section', { class: 'sheet tasks' },
        h('h2', {}, `Danh hiệu ${mine.length}/${TITLES.length}`),
        h('ul', {}, [...open, ...mine].map((t) => {
          const full = mine.includes(t);
          const have = full ? t.goal : Math.min(t.goal, Math.floor(t.have(p)));
          return h('li', { class: full ? 'full' : undefined },
            h('span', { class: 'what' }, t.name),
            h('span', { class: 'pays' }, full ? [icon('check'), ' Có rồi'] : `+${count(t.coins)} xu`),
            h('progress', { max: t.goal, value: have, 'aria-label': `${have} trên ${t.goal}` }),
            h('small', {}, `${t.text}: ${count(have)}/${count(t.goal)}`));
        })))),
    mode: 'room', back: () => app.home(), focus: book,
  };
}

/** Remembered while the page is open. */
let map = SHOWN[0];

/** A stamp for every place the player has come by on foot or on a stroll. */
export function notebookPage(app: App): Screen {
  const { profile: p } = app;
  const about = h('p', { class: 'about', 'aria-live': 'polite' });
  const list = h('ul', { class: 'stamps' });
  const draw = (): void => {
    const had = p.stamps[MAPS[map].id] ?? [];
    about.textContent = `${had.length}/${PLACES[map].length} dấu ở ${MAPS[map].name}. Mỗi dấu ${STAMP_COINS} xu, đủ cả phố thêm ${FULL_COINS} xu.`;
    list.replaceChildren(...PLACES[map].map(({ name }, n) =>
      h('li', { class: had.includes(n) ? 'on' : undefined }, h('span', {}, name), had.includes(n) ? null : h('small', {}, 'chưa ghé'))));
    app.ahead(map);
  };
  const row = stones(map, {}, (next) => {
    map = next;
    draw();
  }, false);
  draw();
  const start = h('button', { type: 'button', class: 'btn go', onclick: () => app.walk(map, 0) }, 'Đi bộ phố này');
  const back = (): void => app.show(recordPage(app));
  return {
    el: h('main', { class: 'page maps booking notebook' },
      topBar('Sổ tay phố phường', back, h('p', { class: 'coins' }, h('b', {}, `${stampsIn(p)}/${ALL_STAMPS}`), ' dấu')), row.el,
      h('div', { class: 'sheet options' }, about, list, start)),
    back, focus: start, key: (e) => row.key(e, start),
  };
}
