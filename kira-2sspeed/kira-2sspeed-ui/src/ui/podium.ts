import type { Look } from '../shop/catalog';
import type { Standing } from '../sim/cup';
import type { App, Screen } from './app';
import { count, h } from './dom';

interface Honours {
  standing: Standing;
  slot: number;
  /** Of everybody in the table, in its order. */
  looks: Look[];
  coins: number;
  back: () => void;
  out: () => void;
}

const TITLES = ['Vô địch cả giải!', 'Á quân cả giải', 'Hạng ba cả giải'];

/** The end of a cup: the first three dance on their steps. Whoever is not among them looks on. */
export const podiumPage = (app: App, { standing: { legs, table }, slot, looks, coins, back, out }: Honours) => (): Screen => {
  const at = table.findIndex((s) => s.slot === slot);
  const dancers = table.slice(0, 3).map((s, i) => ({ name: s.name, look: looks[i], act: 'dance' as const }));
  app.garage.crown(at < 3 ? dancers : [...dancers, { name: table[at].name, look: looks[at], act: 'cool' }]);
  app.garage.dance(true);
  app.sound.dance(true);
  const stand = h('div', { class: 'stand' });
  const again = h('button', { type: 'button', class: 'btn go', onclick: back }, 'Về phòng');
  return {
    el: h('main', { class: 'page podium' },
      stand,
      h('section', { class: 'sign board' },
        h('h1', {}, TITLES[at] ?? `Hạng ${at + 1} cả giải`),
        h('p', {}, `Giải ${legs} chặng`, coins ? h('span', { class: 'record' }, `, thưởng ${count(coins)} xu`) : null),
        h('table', {}, h('caption', {}, 'Điểm cả giải'), h('tbody', {}, table.map((s, i) =>
          h('tr', { class: s.slot === slot ? 'own' : undefined }, h('td', {}, i + 1), h('th', { scope: 'row' }, s.name), h('td', {}, `${s.points} điểm`))))),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: out }, 'Rời phòng'), again))),
    stand, focus: again, back,
    leave() {
      app.garage.dance(false);
      app.garage.gather(null);
      app.sound.dance(false);
    },
  };
};
