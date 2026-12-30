import { modeOf, MODES, type Mode } from '../sim/modes';
import type { CUPS } from '../sim/cup';
import { h } from './dom';
import { choices } from './parts';
import { openSign } from './settings';

/** Whether it does rain: some ways to play are for a dry road only. */
export const pours = (mode: Mode, rain: boolean): boolean => rain && modeOf(mode).rain;

export interface Rules {
  mode: Mode;
  rain: boolean;
  /** Races that are added up, 1 for a single one. */
  cup: number;
}

/** A cup is for those ways to play that end with places. */
export const cupOf = ({ mode, cup }: Rules): number => (modeOf(mode).rivals ? cup : 1);

export const rulesText = (r: Rules): string =>
  modeOf(r.mode).name + (pours(r.mode, r.rain) ? ', mưa' : '') + (cupOf(r) > 1 ? `, giải ${r.cup} chặng` : '');

const LEGS: { value: (typeof CUPS)[number]; label: string }[] = [{ value: 1, label: 'Một trận' }, { value: 3, label: '3 chặng' }, { value: 4, label: '4 chặng' }, { value: 5, label: '5 chặng' }];

/** What kind of race it is going to be, and in what weather. `together`: only what friends can play in a room. */
export function openRules(rules: Rules, pick: (rules: Rules) => void, together = false): void {
  let now = rules;
  const change = (some: Partial<Rules>): void => pick((now = { ...now, ...some }));
  openSign('Kiểu chơi', (close) => [
    h('div', { class: 'modes', role: 'radiogroup', 'aria-label': 'Kiểu chơi' }, MODES.filter((m) => m.room || !together).map((m) =>
      h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(m.id === rules.mode), autofocus: m.id === rules.mode,
        onclick: () => {
          close();
          change({ mode: m.id });
        },
      }, h('b', {}, m.name), h('small', {}, m.note)))),
    h('div', { class: 'field sky' }, h('b', {}, 'Trời'),
      choices('Trời', [{ value: false, label: 'Khô ráo' }, { value: true, label: 'Trời mưa' }], rules.rain, (rain) => change({ rain })),
      h('small', {}, 'Mưa thì đường trơn, phanh dài hơn, và không tính kỷ lục.')),
    h('div', { class: 'field sky' }, h('b', {}, 'Giải đấu'),
      choices('Giải đấu', LEGS, rules.cup as (typeof CUPS)[number], (cup) => change({ cup })),
      h('small', {}, 'Mỗi chặng một đường, hạng cao thì nhiều điểm. Hết giải ba người đầu lên bục.')),
  ]);
}
