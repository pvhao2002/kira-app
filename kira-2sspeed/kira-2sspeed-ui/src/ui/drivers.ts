import { KINDS } from '../shop/catalog';
import { DRIVERS, STATS } from '../shop/drivers';
import { equip } from '../shop/profile';
import type { App, Screen } from './app';
import { h } from './dom';
import { topBar, turn } from './parts';

const WHO = KINDS.indexOf('who');
/** Faces beside each other on the board, as in `.roster`. */
const ACROSS = 4;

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
      type: 'button', class: 'pick', role: 'radio', 'data-who': who, onclick: () => pick(who),
      'aria-label': `${name}. ${role}. ${STATS.map(({ key, label }) => `${label} ${stats[key]}`).join(', ')}`,
    }, face(who), h('b', {}, name)));
  /** The chosen one, large. Readers have heard all of it with the small one. */
  const large = (who: number): HTMLElement => {
    const { name, role, stats } = DRIVERS[who];
    return h('div', { class: 'racer', 'data-who': who, 'aria-hidden': 'true' },
      h('span', { class: 'halo' }),
      h('span', { class: 'rim' }, h('span', { class: 'glass' },
        picture(who, '', 704),
        h('span', { class: 'words' }, h('b', {}, name), h('small', {}, role),
          h('span', { class: 'bars' }, STATS.flatMap(({ key, label }) => {
            const bar = h('span', { class: 'bar' });
            bar.style.setProperty('--value', String(stats[key] / 100));
            return [h('span', {}, label), bar, h('span', {}, stats[key])];
          }))))));
  };
  const move = (by: number): void => pick((profile.look[WHO] + by + DRIVERS.length) % DRIVERS.length);
  const roster = h('div', { class: 'roster', role: 'radiogroup', 'aria-label': 'Tay đua' }, cards);
  const front = h('div', { class: 'front' }, turn('Người trước', -1, move), turn('Người kế', 1, move));
  const draw = (): void => {
    const chosen = DRIVERS[profile.look[WHO]] ? profile.look[WHO] : 0;
    cards.forEach((card, who) => card.setAttribute('aria-checked', String(who === chosen)));
    front.querySelector('.racer')?.remove();
    front.prepend(large(chosen));
    const { offsetTop, offsetHeight } = cards[chosen];
    if (offsetTop < roster.scrollTop || offsetTop + offsetHeight > roster.scrollTop + roster.clientHeight) roster.scrollTop = offsetTop;
  };
  const go = h('button', { type: 'button', class: 'btn go', onclick: next }, on, h('kbd', {}, 'F5'));
  draw();
  return {
    el: h('main', { class: 'page drivers' },
      topBar(title, back),
      h('div', { class: 'racers' }, front, roster),
      go),
    mode: 'room', back, focus: go, ready: next,
    key(e) {
      const [has, here] = [document.activeElement, roster.contains(document.activeElement)];
      if (!here && has !== go && has !== document.body) return;
      if (e.key === 'ArrowRight') move(1);
      else if (e.key === 'ArrowLeft') move(-1);
      else {
        // Up and down inside the board; past its edge the page goes on.
        const to = profile.look[WHO] + (e.key === 'ArrowDown' ? ACROSS : e.key === 'ArrowUp' ? -ACROSS : 0);
        if (!here || to === profile.look[WHO] || !DRIVERS[to]) return;
        pick(to);
      }
      e.preventDefault();
      if (here) cards[profile.look[WHO]].focus();
    },
  };
}
