import { CARS, type Look } from '../shop/catalog';
import { PLACES } from '../sim/places';
import { count, h, icon, type Child } from './dom';

/** Seconds a driver has to think it over. */
export const THINK = 15;
/** The same when the phone takes it by itself: long enough to say no. */
export const SOON = 3;

export interface Offer {
  id: number;
  name: string;
  look: Look;
  /** Places on the map. */
  from: number;
  to: number;
  /** Of the way with the passenger, and what it pays. */
  metres: number;
  fare: number;
}

export const km = (m: number): string => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

export const starRow = (stars: number): HTMLElement =>
  h('span', { class: 'stars', role: 'img', 'aria-label': `${stars} sao` }, Array.from({ length: 5 }, (_, i) => icon('star', i < stars ? 'icon on' : 'icon')));

/** From where to where, one under the other. */
export const wayText = (map: number, from: number, to: number): HTMLElement =>
  h('p', { class: 'from-to' }, h('span', { class: 'from' }, PLACES[map][from].name), h('span', { class: 'to' }, PLACES[map][to].name));

/** The phone on the handlebar: what the app has to say during a ride. It lies over the display of the race. */
export class Board {
  readonly el = h('div', { class: 'board-app' });
  readonly veil = h('div', { class: 'veil' });
  private readonly bar = h('i');
  private readonly title = h('h2');
  private readonly state = h('b');
  /** Has the phone take every offer, or not. */
  readonly toggle = h('button', { type: 'button', class: 'auto', tabindex: -1, title: 'Cuốc tới là nhận luôn', onclick: () => this.turn() }, 'Tự nhận', this.state);
  /** Of the offer: how long it stays, and how much of that is left. */
  private stays = THINK;
  private ends = 0;
  private late: (() => void) | null = null;
  /** Somebody is at the wheel, as far as one can tell. */
  private here = true;

  constructor(private readonly map: number, private auto = false, private readonly changed: (auto: boolean) => void = () => {}) {
    this.mark();
  }

  private turn(): void {
    this.auto = !this.auto;
    this.here = true;
    this.mark();
    this.changed(this.auto);
    if (this.late) this.count();
  }

  private mark(): void {
    this.toggle.setAttribute('aria-pressed', String(this.auto));
    this.state.textContent = this.auto ? 'Bật' : 'Tắt';
  }

  /** From now on the offer waits, for a word or only for a no. */
  private count(): void {
    const { auto, here } = this;
    this.title.textContent = !auto ? 'Có cuốc mới' : here ? 'Sắp tự nhận' : 'Còn đó không?';
    this.stays = this.ends = auto && here ? SOON : THINK;
  }

  /** Puts something else on the screen, or nothing. */
  private put(cls: string, ...what: Child[]): void {
    this.late = null;
    this.el.replaceChildren(...(what.length ? [h('section', { class: `phone ${cls}` }, what)] : []));
  }

  clear(): void {
    this.put('');
  }

  /**
   * `answer` hears yes or no. When the time is up it is no, or yes if the phone takes them by itself; but not while nobody is `here`:
   * the passenger may be another player, who would wait for nothing.
   */
  offer(o: Offer, away: number, answer: (yes: boolean) => void, here = true): void {
    const yes = h('button', { type: 'button', class: 'btn go', tabindex: -1, onclick: () => answer(true) }, 'Nhận', h('kbd', {}, 'Enter'));
    const no = h('button', { type: 'button', class: 'btn', tabindex: -1, onclick: () => answer(false) }, 'Từ chối', h('kbd', {}, '⌫'));
    this.put('offer', this.title, h('p', { class: 'caller' }, h('b', {}, o.name), ` cách ${km(away)}`),
      wayText(this.map, o.from, o.to),
      h('p', { class: 'fare' }, h('b', {}, `${count(o.fare)} xu`), ` cho ${km(o.metres)}`),
      h('div', { class: 'wait' }, this.bar), h('div', { class: 'row' }, no, yes));
    this.here = here;
    this.late = () => answer(this.auto && this.here);
    this.count();
  }

  /** The bar of the offer runs out. */
  step(dt: number): void {
    if (!this.late) return;
    this.ends -= dt;
    this.bar.style.transform = `scaleX(${Math.max(0, this.ends / this.stays).toFixed(3)})`;
    if (this.ends <= 0) this.late();
  }

  searching(fare: number, cancel: () => void): void {
    this.put('search', h('span', { class: 'radar', 'aria-hidden': 'true' }), h('h2', { role: 'status' }, 'Đang tìm tài xế…'), h('p', {}, `Giá ${count(fare)} xu, trả khi tới nơi`),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: cancel }, 'Hủy chuyến')));
  }

  /** Who comes, until the passenger is on board; then with buttons to have it faster or slower. */
  driver(name: string, look: Look, stars: string, cancel: (() => void) | null, pace?: (by: 1 | -1) => void): void {
    this.put('driver-card', h('p', { class: 'caller' }, h('b', {}, name), ` ${stars}`, icon('star', 'icon on')),
      h('p', {}, CARS[look[0]].name),
      cancel ? h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: cancel }, 'Hủy chuyến')) : null,
      pace ? h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn', tabindex: -1, onclick: () => pace(-1) }, 'Từ từ thôi', h('kbd', {}, '↓')),
        h('button', { type: 'button', class: 'btn go', tabindex: -1, onclick: () => pace(1) }, 'Nhanh lên', h('kbd', {}, '↑'))) : null);
  }

  /** What the driver got for it. `stars` is null while the passenger is still thinking. */
  receipt(name: string, fare: number, stars: number | null, tip: number): void {
    this.put('receipt', h('h2', { role: 'status' }, `+${count(fare + tip)} xu`),
      stars === null ? h('p', {}, `${name} đang chấm sao…`) : starRow(stars),
      stars === null ? null : h('p', {}, tip ? `${name} thưởng thêm ${count(tip)} xu` : `Cuốc của ${name}: ${count(fare)} xu`));
  }

  /** Dark while everything is set down somewhere else. */
  dark(on: boolean): void {
    this.veil.classList.toggle('on', on);
  }
}
