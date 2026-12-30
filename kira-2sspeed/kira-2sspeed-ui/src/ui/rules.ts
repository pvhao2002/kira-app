import { modeOf, MODES, type Mode } from '../sim/modes';
import { h } from './dom';
import { openSign } from './settings';

export const rulesText = (mode: Mode): string => modeOf(mode).name;

/** What kind of race it is going to be. */
export function openRules(mode: Mode, pick: (mode: Mode) => void): void {
  openSign('Kiểu chơi', (close) => [
    h('div', { class: 'modes', role: 'radiogroup', 'aria-label': 'Kiểu chơi' }, MODES.map((m) =>
      h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(m.id === mode), autofocus: m.id === mode,
        onclick: () => {
          close();
          pick(m.id);
        },
      }, h('b', {}, m.name), h('small', {}, m.note)))),
  ]);
}
