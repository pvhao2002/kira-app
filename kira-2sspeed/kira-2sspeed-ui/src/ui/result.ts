import type { ResultRow } from '../net/online';
import type { Standing } from '../sim/cup';
import { MAPS } from '../sim/maps';
import { TEAMS } from '../sim/teams';
import type { Screen } from './app';
import { count, h, raceTime } from './dom';
import { medal } from './parts';

export interface Result {
  map: number;
  rows: ResultRow[];
  slot: number;
  coins: number;
  purse: number;
  record: boolean;
  /** Set when it was one race of a cup. */
  cup?: Standing;
  /** Set when two teams were against each other: what they have, and who was in which. */
  teams?: { score: [number, number]; of: (slot: number) => number };
  /** Points; then the time does not matter. */
  points?: number;
  /** A medal that was not there before, 1 for bronze, 0 for none; and what the next one asks for. */
  medal: number;
  goal?: string;
  /** Lines about this race, the most important first. */
  news: string[];
  /** Place in the table of the week, 0 for none; it comes later than the page. */
  week?: Promise<number>;
  table: () => void;
  /** Set when others can race against this run. */
  challenge?: () => void;
  /** Set when there is a time to show off with. */
  brag?: () => void;
  /** Set when a film of the best moment can be made. */
  film?: () => void;
  /** Main button and the way out; online the first one leads back to the room. */
  again: { label: string; go: () => void };
  out: { label: string; go: () => void };
  /** The same race on another street, drawn by lot. */
  other?: () => void;
  ready?: () => void;
}

const TITLES = ['Về nhất!', 'Về nhì', 'Về ba'];

/** How it went for one of them, where somebody catches the others. */
const chase = ({ ms, caught, catches }: ResultRow): string =>
  [caught === 0 ? 'Đi bắt từ đầu' : caught ? `Bị bắt lúc ${raceTime(caught, 1)}` : ms === null ? 'Chưa về đích' : `Thoát, ${raceTime(ms, 1)}`, ...(catches ? [`bắt ${catches}`] : [])].join(', ');

const teamed = ([red, blue]: [number, number]): string => (red === blue ? `Hòa ${red}\u00a0–\u00a0${blue}` : `Đội ${TEAMS[red > blue ? 0 : 1].name} thắng ${Math.max(red, blue)}\u00a0–\u00a0${Math.min(red, blue)}`);

const headline = (r: Result, own: ResultRow | undefined, at: number): string => {
  if (r.teams) return teamed(r.teams.score);
  if (own?.caught === 0) return own.catches ? `Bắt được ${own.catches} người` : 'Không bắt được ai';
  if (own?.caught) return own.catches ? `Bị bắt, bắt lại ${own.catches} người` : 'Bị bắt rồi';
  if (own?.caught === null && own.ms !== null) return 'Thoát rồi!';
  if (r.points !== undefined && (own?.ms != null || own?.out)) return `${count(r.points)} điểm`;
  if (own?.ms == null && !own?.out) return 'Chưa về đích';
  return own.out ? `Bị loại, hạng ${at + 1}` : (TITLES[at] ?? `Về thứ ${at + 1}`);
};

export function resultPage(r: Result): Screen {
  const at = r.rows.findIndex((row) => row.slot === r.slot);
  const own = r.rows[at];
  const best = r.rows[0]?.ms ?? null;
  const again = h('button', { type: 'button', class: 'btn go', onclick: r.again.go }, r.again.label);
  const cupRow = (slot: number) => r.cup?.table.find((s) => s.slot === slot);
  const place = r.cup ? r.cup.table.findIndex((s) => s.slot === r.slot) + 1 : 0;
  /** The service says it in every race, with nobody who catches in most of them. */
  const hunted = r.rows.some((row) => row.caught === 0);
  const line = (row: ResultRow, i: number): HTMLElement =>
    h('tr', { class: row.slot === r.slot ? 'own' : undefined, 'data-side': r.teams?.of(row.slot) },
      h('td', {}, i + 1), h('th', { scope: 'row' }, row.name),
      h('td', {}, row.caught !== undefined && hunted ? chase(row) : row.out ? 'Bị loại' : row.ms === null ? 'Chưa về đích' : i === 0 || best === null ? raceTime(row.ms) : `+${((row.ms - best) / 1000).toFixed(3).replace('.', ',')} giây`),
      r.cup ? h('td', {}, `${cupRow(row.slot)?.points ?? 0} điểm`, h('small', {}, ` +${cupRow(row.slot)?.won ?? 0}`)) : null);
  const week = h('p', { class: 'record', role: 'status', hidden: true });
  void r.week?.then((place) => {
    if (!place) return;
    week.append(`Hạng ${place} tuần này. `, h('button', { type: 'button', class: 'link', onclick: r.table }, 'Xem bảng'));
    week.hidden = false;
  }, () => {});
  return {
    el: h('main', { class: 'page result' },
      h('section', { class: 'sign board' },
        h('h1', {}, headline(r, hunted ? own : own && { ...own, caught: undefined }, at)),
        h('p', {}, r.teams && own ? `Bạn ở đội ${TEAMS[r.teams.of(r.slot)].name}, hạng ${at + 1}. ` : '', MAPS[r.map].name, own?.ms == null ? '' : `, ${raceTime(own.ms)}`),
        r.cup ? h('p', { class: 'record' }, `Chặng ${r.cup.leg}/${r.cup.legs}, bạn đang hạng ${place} cả giải`) : null,
        r.rows.length > 1 ? h('table', {}, h('caption', {}, 'Kết quả'), h('tbody', {}, r.rows.map(line))) : null,
      ),
      h('div', { class: 'sheet pay' },
        medal(r.medal),
        r.news.map((line) => h('p', { class: 'record' }, line)),
        r.record ? h('p', { class: 'record' }, 'Kỷ lục mới của bạn trên đường này') : null,
        r.goal ? h('p', { class: 'help' }, r.goal) : null,
        week,
        h('p', { class: 'coins' }, h('b', {}, `+${count(r.coins)}`), ' xu'),
        h('p', { class: 'help' }, `Trong ví có ${count(r.purse)} xu`),
        r.challenge || r.brag || r.film ? h('div', { class: 'row' },
          r.challenge ? h('button', { type: 'button', class: 'btn', onclick: r.challenge }, 'Thách bạn bè') : null,
          r.brag ? h('button', { type: 'button', class: 'btn', onclick: r.brag }, 'Ảnh khoe') : null,
          r.film ? h('button', { type: 'button', class: 'btn', onclick: r.film }, 'Quay clip') : null) : null,
        h('div', { class: 'row ways' }, h('button', { type: 'button', class: 'btn', onclick: r.out.go }, r.out.label),
          r.other ? h('button', { type: 'button', class: 'btn', onclick: r.other }, 'Đường khác') : null, again),
      )),
    mode: r.ready ? 'room' : 'menu', focus: again, back: r.out.go, ready: r.ready,
  };
}
