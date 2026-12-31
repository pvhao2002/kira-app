import { CARS, KINDS, listOf, type CarItem, type ColorItem, type Kind, type Look } from '../shop/catalog';
import { buy, equip, owns } from '../shop/profile';
import type { Act } from '../view/garage';
import { css } from '../view/textures';
import type { App, Screen } from './app';
import { count, h } from './dom';
import { coins, topBar } from './parts';

const TABS: Record<Kind, { name: string; act: Act }> = {
  car: { name: 'Xe', act: 'rest' },
  paint: { name: 'Sơn', act: 'rest' },
  smoke: { name: 'Khói', act: 'smoke' },
  flame: { name: 'Lửa', act: 'flame' },
  glow: { name: 'Gầm', act: 'glow' },
  wear: { name: 'Áo mũ', act: 'rest' },
  who: { name: 'Tay đua', act: 'rest' },
};

/** Bars show the differences between cars, not absolute numbers: the slowest car still fills a third. */
const STATS: [label: string, of: (car: CarItem) => number][] = [
  ['Tốc độ', (c) => (c.spec.vMax - 45) / 3.4],
  ['Tăng tốc', (c) => (c.spec.accel - 0.94) / 0.18],
  ['Bám cua', (c) => (c.spec.handling - 0.94) / 0.13],
  ['Drift', (c) => (c.spec.drift - 0.94) / 0.17],
  ['N2O', (c) => (c.spec.nitro - 0.94) / 0.19],
];

export function garagePage(app: App): Screen {
  const { profile, garage } = app;
  let kind: Kind = 'car';
  let index = profile.look[0];
  const purse = coins(app);
  const stand = h('div', { class: 'stand' });
  const list = h('div', { class: 'goods', role: 'listbox', 'aria-label': 'Hàng trong gara' });
  const detail = h('div', { class: 'detail' });
  const tabs = KINDS.map((k) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === kind), onclick: () => open(k) }, TABS[k].name));

  const status = (k: Kind, i: number): string => {
    if (profile.look[KINDS.indexOf(k)] === i) return 'Đang dùng';
    if (owns(profile, k, i)) return 'Đã có';
    return `${count(listOf(k)[i].price)} xu`;
  };

  const drawList = (): void => {
    list.replaceChildren(...listOf(kind).map((item, i) => {
      const color = kind === 'car' ? CARS[i].color : (item as ColorItem).color;
      const cycle = kind !== 'car' && (item as ColorItem).cycle;
      const dot = h('i', { class: cycle ? 'dot many' : color === null ? 'dot none' : 'dot' });
      if (color !== null && !cycle) dot.style.background = css(color);
      return h('button', {
        type: 'button', role: 'option', 'aria-selected': String(i === index), class: owns(profile, kind, i) ? 'owned' : undefined,
        onclick: (e: MouseEvent) => {
          pick(i);
          // With Enter: on to the button that buys it or puts it on.
          if (e.detail === 0) (detail.querySelector<HTMLElement>('.btn:not(:disabled)') ?? (list.children[i] as HTMLElement)).focus();
        },
      }, kind === 'who' ? null : dot, h('span', {}, item.name, h('small', {}, status(kind, i))));
    }));
  };

  const drawDetail = (): void => {
    const item = listOf(kind)[index];
    const mine = owns(profile, kind, index);
    const worn = profile.look[KINDS.indexOf(kind)] === index;
    const short = item.price - profile.coins;
    const action = h('button', { type: 'button', class: 'btn go', disabled: worn || (!mine && short > 0), onclick: act }, worn ? 'Đang dùng' : mine ? 'Dùng' : `Mua ${count(item.price)} xu`);
    detail.replaceChildren(
      h('h2', {}, item.name),
      kind === 'car' ? h('p', {}, CARS[index].note) : '',
      kind === 'car'
        ? h('dl', { class: 'stats' }, STATS.flatMap(([label, of]) => {
          const bar = h('i');
          bar.style.transform = `scaleX(${Math.min(1, Math.max(0.05, of(CARS[index]))).toFixed(3)})`;
          return [h('dt', {}, label), h('dd', {}, bar)];
        }))
        : '',
      !mine && short > 0 ? h('p', { class: 'short' }, `Còn thiếu ${count(short)} xu. Đua thêm vài trận nhé.`) : '',
      action,
    );
  };

  const draw = (): void => {
    drawList();
    drawDetail();
    (purse.firstChild as HTMLElement).textContent = count(profile.coins);
  };

  /** Shows the item on the car at once, bought or not. */
  const pick = (i: number): void => {
    index = i;
    const look = [...profile.look] as Look;
    look[KINDS.indexOf(kind)] = i;
    garage.show({ name: profile.name, look });
    garage.play(TABS[kind].act);
    // Clothes are tried on by the driver, on foot and without the helmet.
    if (kind === 'wear' || kind === 'who') garage.model({ name: profile.name, look, act: 'cool' }, kind === 'who' ? 'face' : 'clothes');
    else garage.gather(null);
    draw();
    list.children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  function act(): void {
    if (owns(profile, kind, index)) equip(profile, kind, index);
    else if (buy(profile, kind, index) !== 'ok') return;
    else app.sound.play('coin');
    app.save();
    app.online.look(profile.look);
    draw();
    (list.children[index] as HTMLElement | undefined)?.focus();
  }

  function open(next: Kind): void {
    kind = next;
    tabs.forEach((t, i) => t.setAttribute('aria-selected', String(KINDS[i] === kind)));
    pick(profile.look[KINDS.indexOf(kind)]);
    list.scrollTo({ top: 0, left: 0 });
  }

  draw();
  const leave = (): void => app.home();
  return {
    el: h('main', { class: 'page garage' },
      topBar('Shopping', leave, purse), stand,
      h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Loại hàng' }, tabs),
      h('section', { class: 'shelf' }, list, detail)),
    stand, back: leave, focus: tabs[0],
    // Whatever the keyboard gets to is tried on at once.
    moved(to) {
      const i = [...list.children].indexOf(to);
      if (i < 0 || i === index) return;
      pick(i);
      (list.children[index] as HTMLElement).focus();
    },
    leave() {
      garage.gather(null);
      garage.show(profile);
      garage.play('rest');
    },
  };
}

