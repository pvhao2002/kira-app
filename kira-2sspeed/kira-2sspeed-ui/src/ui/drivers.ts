import { KINDS } from '../shop/catalog';
import { DRIVERS, STATS } from '../shop/drivers';
import { equip } from '../shop/profile';
import type { App, Screen } from './app';
import { h } from './dom';
import { topBar } from './parts';

const WHO = KINDS.indexOf('who');

/** Pictures the owner of the game supplied, cut by the driver's name: whole for the card, the face for small frames. */
const PICTURES = import.meta.glob<string>('../art/drivers/*.webp', { eager: true, query: '?url', import: 'default' });
const picture = (who: number, part: '' | '.face', size: number): HTMLImageElement =>
  h('img', { src: PICTURES[`../art/drivers/${DRIVERS[who].name.toLowerCase()}${part}.webp`], alt: '', width: size, height: size, decoding: 'async', draggable: 'false' });

export const face = (who: number): HTMLImageElement => picture(who, '.face', 192);

/** Fetches the pictures ahead of the page. */
export const preload = (): void => Object.values(PICTURES).forEach((src) => (new Image().src = src));

/** Before the race: who sits in the vehicle also decides how it runs. */
export function driverPage(app: App, next: () => void, back: () => void, on = 'Vào phòng', title = 'Chọn tay đua'): Screen {
  const { profile } = app;
  const pick = (who: number): void => {
    if (who === profile.look[WHO] || !DRIVERS[who]) return;
    equip(profile, 'who', who);
    app.save();
    app.online.look(profile.look);
    draw();
  };
  const cards = DRIVERS.map(({ name, role, stats }, who) =>
    h('button', {
      type: 'button', class: 'racer', role: 'radio', 'data-who': who, onclick: () => pick(who),
      'aria-label': `${name}. ${role}. ${STATS.map(({ key, label }) => `${label} ${stats[key]}`).join(', ')}`,
    },
    h('span', { class: 'halo' }),
    h('span', { class: 'rim' }, h('span', { class: 'glass' },
      picture(who, '', 704),
      h('span', { class: 'words' }, h('b', {}, name), h('small', {}, role),
        h('span', { class: 'bars' }, STATS.flatMap(({ key, label }) => {
          const bar = h('span', { class: 'bar' });
          bar.style.setProperty('--value', String(stats[key] / 100));
          return [h('span', {}, label), bar, h('span', {}, stats[key])];
        })))))));
  const draw = (): void => cards.forEach((card, who) => card.setAttribute('aria-checked', String(who === profile.look[WHO])));
  const go = h('button', { type: 'button', class: 'btn go', onclick: next }, on, h('kbd', {}, 'F5'));
  draw();
  return {
    el: h('main', { class: 'page drivers' },
      topBar(title, back),
      h('div', { class: 'racers', role: 'radiogroup', 'aria-label': 'Tay đua' }, cards),
      go),
    mode: 'room', back, focus: go, ready: next,
    key(e) {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      pick(profile.look[WHO] + by);
    },
  };
}
