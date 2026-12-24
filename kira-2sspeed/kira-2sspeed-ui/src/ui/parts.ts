import { MAPS, trackOf } from '../sim/maps';
import { Outline } from '../view/minimap';
import type { App } from './app';
import { count, h, icon, raceTime, shape, type Child } from './dom';

/** Kilometre stones: one per map. Shared by the map page and the lobby. */

export const coins = (app: App): HTMLElement => h('p', { class: 'coins' }, h('b', {}, count(app.profile.coins)), ' xu');

export function topBar(title: string, back: () => void, ...right: Child[]): HTMLElement {
  return h('header', { class: 'top' },
    h('button', { type: 'button', class: 'btn back', onclick: back }, icon('back'), 'Quay lại'),
    h('h1', {}, title),
    ...right,
  );
}

export interface Choice<T> {
  value: T;
  label: string;
}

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

const LEVELS = ['', 'Dễ', 'Hơi dễ', 'Vừa', 'Khó', 'Rất khó'];
const outlines: string[] = [];
const outline = (map: number): string => (outlines[map] ??= new Outline(trackOf(map), 100, 8).d);

export interface Stones {
  el: HTMLElement;
  select(map: number): void;
  move(by: number): void;
  readonly map: number;
}

/** Pick a map from a row of kilometre stones. `change` is null for those who may only look. */
export function stones(selected: number, best: Record<string, number>, change: ((map: number) => void) | null): Stones {
  let map = selected;
  const list = MAPS.map((def, i) =>
    h('button', { type: 'button', class: 'stone', role: 'radio', 'aria-checked': String(i === map), disabled: change === null, onclick: () => pick(i) },
      h('span', { class: 'cap' }, `${(trackOf(i).length / 1000).toFixed(1).replace('.', ',')} km`),
      shape(outline(i), '0 0 100 100', 'lapline'),
      h('span', { class: 'name' }, def.name),
      h('span', { class: 'level', role: 'img', 'aria-label': `Độ khó: ${LEVELS[def.level]}`, title: LEVELS[def.level] },
        Array.from({ length: 5 }, (_, k) => icon('chevron', k < def.level ? 'icon on' : 'icon'))),
      best[def.id] ? h('span', { class: 'best' }, `Kỷ lục ${raceTime(best[def.id])}`) : null,
    ));
  const el = h('div', { class: 'stones', role: 'radiogroup', 'aria-label': 'Đường đua' }, list);
  const select = (next: number): void => {
    map = next;
    list.forEach((b, i) => b.setAttribute('aria-checked', String(i === map)));
    const b = list[map];
    // Scrolls the row only, never the page.
    el.scrollTo({ left: b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
  };
  const pick = (next: number): void => {
    select(next);
    change?.(next);
  };
  return {
    el, select,
    move: (by) => pick((map + by + MAPS.length) % MAPS.length),
    get map() {
      return map;
    },
  };
}
