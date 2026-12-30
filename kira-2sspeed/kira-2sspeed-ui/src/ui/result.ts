import type { ResultRow } from '../net/online';
import { MAPS } from '../sim/maps';
import type { Screen } from './app';
import { count, h, raceTime } from './dom';

export interface Result {
  map: number;
  rows: ResultRow[];
  slot: number;
  coins: number;
  purse: number;
  record: boolean;
  /** Lines about this race, the most important first. */
  news: string[];
  /** Set when others can race against this run. */
  challenge?: () => void;
  /** Set when there is a time to show off with. */
  brag?: () => void;
  /** Main button and the way out; online the first one leads back to the room. */
  again: { label: string; go: () => void };
  out: { label: string; go: () => void };
  ready?: () => void;
}

const TITLES = ['Về nhất!', 'Về nhì', 'Về ba'];

export function resultPage(r: Result): Screen {
  const at = r.rows.findIndex((row) => row.slot === r.slot);
  const own = r.rows[at];
  const best = r.rows[0]?.ms ?? null;
  const again = h('button', { type: 'button', class: 'btn go', onclick: r.again.go }, r.again.label);
  const line = (row: ResultRow, i: number): HTMLElement =>
    h('tr', { class: row.slot === r.slot ? 'own' : undefined },
      h('td', {}, i + 1), h('th', { scope: 'row' }, row.name),
      h('td', {}, row.ms === null ? 'Chưa về đích' : i === 0 || best === null ? raceTime(row.ms) : `+${((row.ms - best) / 1000).toFixed(3).replace('.', ',')} giây`));
  return {
    el: h('main', { class: 'page result' },
      h('section', { class: 'sign board' },
        h('h1', {}, own?.ms == null ? 'Chưa về đích' : (TITLES[at] ?? `Về thứ ${at + 1}`)),
        h('p', {}, MAPS[r.map].name, own?.ms == null ? '' : `, ${raceTime(own.ms)}`),
        h('table', {}, h('caption', {}, 'Kết quả'), h('tbody', {}, r.rows.map(line))),
      ),
      h('div', { class: 'sheet pay' },
        r.news.map((line) => h('p', { class: 'record' }, line)),
        r.record ? h('p', { class: 'record' }, 'Kỷ lục mới của bạn trên đường này') : null,
        h('p', { class: 'coins' }, h('b', {}, `+${count(r.coins)}`), ' xu'),
        h('p', { class: 'help' }, `Trong ví có ${count(r.purse)} xu`),
        r.challenge || r.brag ? h('div', { class: 'row' },
          r.challenge ? h('button', { type: 'button', class: 'btn', onclick: r.challenge }, 'Thách bạn bè') : null,
          r.brag ? h('button', { type: 'button', class: 'btn', onclick: r.brag }, 'Ảnh khoe') : null) : null,
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: r.out.go }, r.out.label), again),
      )),
    mode: r.ready ? 'room' : 'menu', focus: again, back: r.out.go, ready: r.ready,
  };
}
