import { gatesOf, WORDS } from '../sim/gates';
import { MAPS, SHOWN } from '../sim/maps';
import { PLACES } from '../sim/places';
import type { App, Screen } from './app';
import { h } from './dom';
import { driverPage } from './drivers';
import { stones, topBar } from './parts';
import { openSign } from './settings';

/** Remembered while the page is open. */
let map = SHOWN[0];
let from = 0;

/** First whose shoes, then which street. */
export const walkPage = (app: App): Screen => driverPage(app, () => app.show(streetPage(app)), () => app.home(), 'Chọn phố', 'Chọn nhân vật');

export function streetPage(app: App): Screen {
  const about = h('p', { class: 'about', 'aria-live': 'polite' });
  const pick = h('select', { id: 'from', onchange: () => (from = Number(pick.value)) });
  const draw = (): void => {
    from = 0;
    about.textContent = `${PLACES[map].length} chỗ để ghé ở ${MAPS[map].name}`;
    pick.replaceChildren(...PLACES[map].map(({ name }, value) => h('option', { value }, name)));
    pick.value = '0';
    app.ahead(map);
  };
  const row = stones(map, {}, (next) => {
    map = next;
    draw();
  }, false);
  draw();
  const start = h('button', { type: 'button', class: 'btn go', onclick: () => app.walk(map, from) }, 'Vào phố');
  const back = (): void => app.show(walkPage(app));
  return {
    el: h('main', { class: 'page maps booking' },
      topBar('Đi bộ ở đâu?', back), row.el,
      h('div', { class: 'sheet options' }, about,
        h('div', {}, h('label', { for: 'from' }, 'Bắt đầu từ'), pick),
        start)),
    back, focus: start, key: (e) => row.key(e, start),
  };
}

/** Where to go without walking there. `been`: places that have been seen. */
export function openPlaces(map: number, been: ReadonlySet<number>, go: (place: number) => void, closed: () => void): void {
  let next = closed;
  const gateAt = (place: number): Node | null => {
    const gate = gatesOf(map).find((g) => g.place === place);
    return gate ? h('small', {}, `${WORDS[gate.by]} ${MAPS[gate.to.map].name}`) : null;
  };
  openSign('Đi tới…', (close) => [
    h('div', { class: 'column places' }, PLACES[map].map(({ name }, n) =>
      h('button', {
        type: 'button', class: been.has(n) ? 'btn seen' : 'btn', autofocus: n === 0,
        onclick: () => {
          next = () => {
            closed();
            go(n);
          };
          close();
        },
      }, h('span', {}, name), gateAt(n)))),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: close }, 'Đi bộ tiếp')),
  ], () => next());
}
