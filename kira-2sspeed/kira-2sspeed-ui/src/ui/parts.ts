import { RANDOM } from '../party';
import { barsStay } from '../screen';
import { MAPS, SHOWN, trackOf } from '../sim/maps';
import { goalsOf, medalOf, MEDALS } from '../sim/medals';
import type { City } from '../sim/track';
import { Outline } from '../view/minimap';
import type { App } from './app';
import { count, h, icon, raceTime, shape, type Child } from './dom';

export const coins = (app: App): HTMLElement => h('p', { class: 'coins' }, h('b', {}, count(app.profile.coins)), ' xu');

export function topBar(title: string, back: () => void, ...right: (Child | Child[])[]): HTMLElement {
  return h('header', { class: 'top' },
    h('button', { type: 'button', class: 'btn back', onclick: back }, icon('back'), 'Quay lại'),
    h('h1', {}, title),
    ...right,
  );
}

/** The only way to the whole screen there. Coins and vehicles do not move along, so it is best done before the first race. */
export const iphoneHint = (): Child =>
  (barsStay() ? h('p', { class: 'help' }, 'Muốn chơi toàn màn hình trên iPhone, iPad: trong Safari bấm Chia sẻ, chọn "Thêm vào Màn hình chính", rồi mở game từ biểu tượng đó.') : null);

export interface Choice<T> {
  value: T;
  label: string;
}

/** A round button beside a row: to the one before, or after. */
export const turn = (label: string, by: 1 | -1, go: (by: number) => void): HTMLElement =>
  h('button', { type: 'button', class: by < 0 ? 'turn before' : 'turn after', 'aria-label': label, title: label, onclick: () => go(by) }, icon('chevron'));

/** A row of options of which one is on. */
export function choices<T>(label: string, options: readonly Choice<T>[], value: T, change: (value: T) => void): HTMLElement {
  const buttons = options.map((o) =>
    h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(o.value === value),
      onclick: () => {
        buttons.forEach((b, i) => b.setAttribute('aria-checked', String(options[i].value === o.value)));
        change(o.value);
      },
    }, o.label));
  return h('div', { class: 'choices', role: 'radiogroup', 'aria-label': label }, buttons);
}

export function stepper(label: string, unit: string, value: number, min: number, max: number, change: (value: number) => void): HTMLElement {
  const text = document.createTextNode(String(value));
  const less = h('button', { type: 'button', 'aria-label': `Bớt ${unit}`, onclick: () => set(value - 1) }, '−');
  const more = h('button', { type: 'button', 'aria-label': `Thêm ${unit}`, onclick: () => set(value + 1) }, '+');
  const set = (next: number): void => {
    value = Math.min(max, Math.max(min, next));
    text.data = String(value);
    less.disabled = value === min;
    more.disabled = value === max;
    change(value);
  };
  less.disabled = value === min;
  more.disabled = value === max;
  return h('div', { class: 'stepper', role: 'group', 'aria-label': label }, less, h('output', {}, text, ` ${unit}`), more);
}

/** The best medal somebody has on a street, 1 for bronze; nothing for 0. */
export const medal = (level: number): Child =>
  (level === 0 ? null : h('span', { class: `medal m${level}`, role: 'img', 'aria-label': `Huy chương ${MEDALS[level - 1].toLowerCase()}`, title: `Huy chương ${MEDALS[level - 1].toLowerCase()}` }, icon('medal')));

/** What to go for next on a street, or that there is nothing left. */
export function nextGoal(id: string, best: number | undefined): string {
  const goal = goalsOf(id)[medalOf(id, best)];
  return goal === undefined ? 'Đủ bốn huy chương' : `Huy chương ${MEDALS[medalOf(id, best)].toLowerCase()}: ${raceTime(goal, 1)}`;
}

const LEVELS = ['', 'Dễ', 'Hơi dễ', 'Vừa', 'Khó', 'Rất khó'];
const outlines: string[] = [];
const outline = (map: number): string => (outlines[map] ??= new Outline(trackOf(map), 100, 8).d);

export interface Stones {
  el: HTMLElement;
  /** To the next stone in the row; past its end comes the next group. */
  move(by: number): void;
  /** The arrows to the sides, while the row or the button `go` that starts it all has the keyboard. */
  key(e: KeyboardEvent, go: HTMLElement): void;
}

/** A look down each street, taken in the game (art/README.md). */
const PHOTOS = import.meta.glob<string>('../art/maps/*.webp', { eager: true, query: '?url', import: 'default' });
const photoOf = (map: number): string | undefined => PHOTOS[`../art/maps/${MAPS[map].id}.webp`];
export const photo = (map: number): Child => (photoOf(map) ? h('img', { src: photoOf(map), alt: '', width: 480, height: 300, decoding: 'async' }) : null);

export const CITIES: Record<City, string> = { sg: 'Sài Gòn', hn: 'Hà Nội', long: 'Đường dài' };

/** All stones, as the arrows go along them. */
const ROW = [RANDOM, ...SHOWN];

/** From the start to the finish, or once round. */
export const lengthOf = (map: number): string => `${(trackOf(map).span / 1000).toFixed(1).replace('.', ',')} km`;

/** A road from one place to another has a line for each of them; one that calls at a third has its end on the second line. */
function linesOf(name: string): Child[] {
  const at = name.lastIndexOf(' – ');
  return at < 0 ? [name] : [name.slice(0, at + 2), h('br'), name.slice(at + 3)];
}

/** Pick a street from a row of kilometre stones, one group at a time. The first stone leaves it to chance (`RANDOM`), if there is one. */
export function stones(selected: number, best: Record<string, number>, change: (map: number) => void, chance = true): Stones {
  let map = selected;
  let city: City = map === RANDOM ? 'sg' : MAPS[map].city;
  const stone = (i: number, cap: string, ...rest: Child[]): HTMLButtonElement =>
    h('button', { type: 'button', class: i === RANDOM ? 'stone lot' : 'stone', role: 'radio', onclick: () => pick(i) }, h('span', { class: 'cap' }, cap), rest);
  const lot = stone(RANDOM, '?',
    h('span', { class: 'photo' }, [1, 5, 3, 9].map(photo)), h('span', { class: 'name' }, 'Ngẫu nhiên'), h('span', { class: 'level' }, `1 trong ${MAPS.length} đường`));
  const list = MAPS.map((def, i) => stone(i, lengthOf(i),
    h('span', { class: 'photo' }, photo(i), shape(outline(i), '0 0 100 100', 'lapline')),
    h('span', { class: 'name' }, linesOf(def.name)),
    h('span', { class: 'level', role: 'img', 'aria-label': `Độ khó: ${LEVELS[def.level]}`, title: LEVELS[def.level] },
      Array.from({ length: 5 }, (_, k) => icon('chevron', k < def.level ? 'icon on' : 'icon'))),
    best[def.id] ? h('span', { class: 'best' }, `Kỷ lục ${raceTime(best[def.id])}`) : null,
    medal(medalOf(def.id, best[def.id])),
  ));
  const row = h('div', { class: 'stones', role: 'radiogroup', 'aria-label': 'Đường đua' }, chance ? lot : null, list);
  const cities = choices('Nhóm đường', (Object.keys(CITIES) as City[]).map((value) => ({ value, label: CITIES[value] })), city, (next) => {
    city = next;
    show();
    row.scrollTo({ left: 0 });
  });
  const show = (): void => {
    lot.setAttribute('aria-checked', String(map === RANDOM));
    list.forEach((b, i) => {
      b.setAttribute('aria-checked', String(i === map));
      b.hidden = MAPS[i].city !== city;
    });
    cities.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-checked', String(Object.keys(CITIES)[i] === city)));
  };
  const pick = (next: number): void => {
    map = next;
    if (map !== RANDOM) city = MAPS[map].city;
    show();
    const b = map === RANDOM ? lot : list[map];
    // Scrolls the row only, never the page.
    row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    change(next);
  };
  const move = (by: number): void => {
    const all = chance ? ROW : SHOWN;
    pick(all[(all.indexOf(map) + by + all.length) % all.length]);
  };
  row.addEventListener('wheel', (e) => {
    if (row.scrollWidth <= row.clientWidth || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    e.preventDefault();
    row.scrollLeft += e.deltaY;
  }, { passive: false });
  const key = (e: KeyboardEvent, go: HTMLElement): void => {
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const [has, here] = [document.activeElement, row.contains(document.activeElement)];
    if (!by || !(here || has === go || has === document.body)) return;
    e.preventDefault();
    move(by);
    if (here) row.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  };
  show();
  return { key, el: h('div', { class: 'streets' }, cities, h('div', { class: 'lane' }, turn('Đường trước', -1, move), row, turn('Đường kế', 1, move))), move };
}
