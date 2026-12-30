import { modeOf, MODES, type Mode } from '../sim/modes';
import { h } from './dom';
import { choices } from './parts';
import { openSign } from './settings';

/** Whether it does rain: some ways to play are for a dry road only. */
export const pours = (mode: Mode, rain: boolean): boolean => rain && modeOf(mode).rain;

export const rulesText = (mode: Mode, rain: boolean): string => modeOf(mode).name + (pours(mode, rain) ? ', mưa' : '');

/** What kind of race it is going to be, and in what weather. `together`: only what friends can play in a room. */
export function openRules(mode: Mode, rain: boolean, pick: (mode: Mode, rain: boolean) => void, together = false): void {
  openSign('Kiểu chơi', (close) => [
    h('div', { class: 'modes', role: 'radiogroup', 'aria-label': 'Kiểu chơi' }, MODES.filter((m) => m.room || !together).map((m) =>
      h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(m.id === mode), autofocus: m.id === mode,
        onclick: () => {
          close();
          pick(m.id, rain);
        },
      }, h('b', {}, m.name), h('small', {}, m.note)))),
    h('div', { class: 'field sky' }, h('b', {}, 'Trời'),
      choices('Trời', [{ value: false, label: 'Khô ráo' }, { value: true, label: 'Trời mưa' }], rain, (next) => pick(mode, (rain = next))),
      h('small', {}, 'Mưa thì đường trơn, phanh dài hơn, và không tính kỷ lục.')),
  ]);
}
