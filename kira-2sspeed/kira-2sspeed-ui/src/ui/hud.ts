import { clamp } from '../sim/math';
import type { Racer } from '../sim/race';
import type { Track } from '../sim/track';
import { Minimap } from '../view/minimap';
import { count, h, icon, raceTime } from './dom';
import { BANK, CHAIN } from '../sim/score';
import { DriverFrame } from './driver';
import { itemPicture } from '../gear';
import { ITEMS } from '../sim/items';
import { Wheel } from './wheel';

export interface Rider {
  slot: number;
  name: string;
  /** For the small map. */
  color: string;
  /** Which of two sides, where there are. */
  side?: number;
  own: boolean;
}

const CHEVRONS = 12;
/** Segments of a seven-segment digit: top, top right, bottom right, bottom, bottom left, top left, middle. */
const DIGITS = ['1111110', '0110000', '1101101', '1111001'];

/**
 * Everything shown over the race. The game calls it every frame; it touches the page only where something changed, and
 * numbers that run (time, speed) at most ten to twenty times a second.
 */
export class Hud {
  readonly el: HTMLElement;
  readonly map: Minimap;
  readonly wheel: Wheel;
  readonly driver: DriverFrame;
  private readonly rank = h('b');
  private readonly behind = h('p', { class: 'gap', hidden: true });
  private readonly rows: { el: HTMLElement; name: Text }[];
  private readonly names = new Map<number, Rider>();
  private readonly list = h('ol', { class: 'order', 'aria-label': 'Thứ hạng' });
  private readonly lap = document.createTextNode('1');
  private readonly task = h('p', { class: 'task', hidden: true });
  private readonly time = document.createTextNode('0:00.0');
  private readonly speed = document.createTextNode('0');
  private readonly bars: HTMLElement[] = [];
  private readonly bottles = [h('span', { class: 'bottle' }, icon('bottle')), h('span', { class: 'bottle' }, icon('bottle'))];
  private readonly note = h('p', { class: 'note', role: 'status' });
  private readonly cue = h('p', { class: 'cue', hidden: true }, h('kbd', {}, 'W'), 'Phun nhỏ');
  private readonly hint = h('p', { class: 'coach', role: 'status', hidden: true });
  private readonly light = h('div', { class: 'light', hidden: true });
  private readonly segments: HTMLElement[] = [];
  private readonly close = h('p', { class: 'close-in', hidden: true });
  /** Only there in a drive for points. */
  private points: { total: Text; chain: HTMLElement; sum: Text; times: Text; bar: HTMLElement } | null = null;

  /** Only there in a race with items. */
  private pocket: HTMLElement | null = null;
  private haze: HTMLElement | null = null;

  private shownRank = 0;
  private shownLap = 0;
  private shownTenths = -1;
  private shownSpeed = -1;
  private shownBars = -1;
  private shownBottles = -1;
  private shownCue = false;
  private shownLight = -1;
  private shownClose = -1;
  private noteUntil = 0;
  private readonly shownOrder: number[] = [];
  /** Hundreds of metres from start to finish of an open road; 0 for a loop. */
  private readonly way: number;

  constructor(riders: readonly Rider[], private readonly laps: number, track: Track, wheels: 2 | 4, who: number, onPause: () => void) {
    for (const r of riders) this.names.set(r.slot, r);
    this.way = track.open ? track.span / 100 : 0;
    this.map = new Minimap(track);
    this.wheel = new Wheel(wheels);
    this.driver = new DriverFrame(who);
    this.rows = riders.map(() => {
      const name = document.createTextNode('');
      const el = h('li', {}, name);
      this.list.append(el);
      return { el, name };
    });
    for (let i = 0; i < CHEVRONS; i++) this.bars.push(h('i'));
    for (let i = 0; i < 7; i++) this.segments.push(h('i'));
    this.light.append(h('span', { class: 'lamp red' }), h('span', { class: 'lamp amber' }), h('span', { class: 'lamp green' }), h('span', { class: 'led' }, this.segments));
    this.el = h('div', { class: riders.length > 1 ? 'hud' : 'hud lone' },
      h('div', { class: 'place' },
        h('p', { class: 'rank' }, this.rank, `/${riders.length}`),
        this.behind,
        this.list,
      ),
      h('div', { class: 'clock' },
        h('p', { class: 'lap' }, track.open ? ['Còn ', this.lap, ' km'] : ['Vòng ', this.lap, `/${laps}`]), h('p', { class: 'time' }, this.time), this.task),
      this.map.canvas,
      this.driver.el, this.wheel.el,
      h('button', { class: 'pause', type: 'button', 'aria-label': 'Tạm dừng', onclick: onPause }, icon('pause')),
      h('div', { class: 'dash' },
        h('p', { class: 'speed' }, this.speed, h('small', {}, 'km/h')),
        h('div', { class: 'gauge', role: 'img', 'aria-label': 'Bình N2O' }, h('span', { class: 'bars' }, this.bars), this.bottles),
      ),
      this.hint, this.light, this.note, this.cue, this.close,
    );
  }

  /** A line in the middle of the screen; the newest one wins. */
  say(text: string, ms = 1400): void {
    this.note.textContent = text;
    this.note.classList.remove('pop');
    void this.note.offsetWidth; // restarts the animation
    this.note.classList.add('pop');
    this.noteUntil = performance.now() + ms;
  }

  /** What there is to do right now, under the clock; null for nothing. `alarm`: in red. */
  brief(text: string | null, alarm = false): void {
    if ((this.task.textContent || null) !== text) this.task.textContent = text ?? '';
    this.task.hidden = text === null;
    this.task.classList.toggle('alarm', alarm);
  }

  /** In place of the clock, for a drive that is not timed. */
  dial(text: string): void {
    if (this.time.data !== text) this.time.data = text;
  }

  /** Drift points: what is safe, and the chain that is not yet. `left`: seconds until it is. */
  score(total: number, chain: number, times: number, left: number): void {
    if (!this.points) {
      const [all, sum, by, bar] = [document.createTextNode(''), document.createTextNode(''), document.createTextNode(''), h('i')];
      const el = h('div', { class: 'chain' }, h('p', {}, h('b', {}, '+', sum), h('span', {}, '×', by)), h('div', { class: 'wait' }, bar));
      this.points = { total: all, chain: el, sum, times: by, bar };
      this.el.append(h('p', { class: 'total' }, h('b', {}, all), ' điểm'), el);
    }
    const { points: p } = this;
    const set = (t: Text, v: string): void => {
      if (t.data !== v) t.data = v;
    };
    set(p.total, count(total));
    p.chain.classList.toggle('on', chain > 0);
    if (chain <= 0) return;
    set(p.sum, count(chain));
    set(p.times, String(times));
    p.chain.dataset.times = String(Math.min(CHAIN, times));
    p.bar.style.transform = `scaleX(${Math.max(0, left / BANK).toFixed(2)})`;
  }

  /** What the player has in their pocket, as a place in `ITEMS`, or -1; it takes the place of the N2O. */
  item(n: number): void {
    if (!this.pocket) {
      this.pocket = h('div', { class: 'pocket', role: 'status' });
      this.el.classList.add('items');
      this.el.querySelector('.dash')!.append(this.pocket);
    }
    this.el.classList.toggle('loaded', n >= 0);
    this.pocket.replaceChildren(...(n < 0 ? [h('span', { class: 'none' }, '?')] : [itemPicture(n), h('span', {}, h('b', {}, ITEMS[n].name), h('kbd', {}, 'Ctrl'))]));
  }

  /** Smoke in the player's eyes; it clears by itself. */
  smoke(): void {
    this.haze?.remove();
    this.el.prepend((this.haze = h('div', { class: 'haze', 'aria-hidden': 'true' })));
  }

  /** What the coach says, until it says something else. */
  teach(text: string | null): void {
    if ((this.hint.textContent || null) === text) return;
    this.hint.textContent = text ?? '';
    this.hint.hidden = text === null;
  }

  /** 3, 2, 1 before the start, 0 at GO, null when it is put away. Returns true when it has changed. */
  countdown(n: number | null): boolean {
    const next = n ?? -2;
    if (next === this.shownLight) return false;
    this.shownLight = next;
    this.light.hidden = n === null;
    if (n === null) return true;
    this.light.dataset.on = n === 0 ? 'green' : n === 1 ? 'amber' : 'red';
    this.segments.forEach((s, i) => s.classList.toggle('on', DIGITS[n][i] === '1'));
    return true;
  }

  /** How far it is to the next one in front, or to the second; null for nobody. */
  gap(to: { slot: number; seconds: number } | null): void {
    this.behind.hidden = to === null;
    if (!to) return;
    const text = `${to.seconds < 0 ? 'Hơn' : 'Cách'} ${this.names.get(to.slot)?.name ?? ''} ${Math.abs(to.seconds).toFixed(1).replace('.', ',')} giây`;
    if (this.behind.textContent !== text) this.behind.textContent = text;
  }

  /** Red is 0, blue 1, in the list of places. */
  side(slot: number, side: number): void {
    this.names.get(slot)!.side = side;
    this.shownOrder.fill(-1);
  }

  standings(order: readonly Racer[], own: number): void {
    for (let i = 0; i < order.length; i++) {
      const { slot } = order[i];
      if (this.shownOrder[i] === slot) continue;
      this.shownOrder[i] = slot;
      this.rows[i].name.data = this.names.get(slot)?.name ?? '';
      this.rows[i].el.classList.toggle('own', slot === own);
      this.rows[i].el.dataset.side = String(this.names.get(slot)?.side ?? '');
    }
    for (let i = 0; i < order.length; i++) {
      if (order[i].slot !== own || this.shownRank === i + 1) continue;
      this.shownRank = i + 1;
      this.rank.textContent = String(i + 1);
    }
  }

  update(raceMs: number, progress: number, speed: number, gauge: number, bottles: number, cue: boolean, closeMs: number): void {
    const lap = this.way ? Math.ceil(clamp(1 - progress, 0, 1) * this.way) : clamp(Math.floor(progress) + 1, 1, this.laps);
    if (lap !== this.shownLap) {
      this.shownLap = lap;
      this.lap.data = this.way ? (lap / 10).toFixed(1).replace('.', ',') : String(lap);
    }
    const tenths = Math.max(0, Math.floor(raceMs / 100));
    if (tenths !== this.shownTenths) {
      this.shownTenths = tenths;
      this.time.data = raceTime(raceMs, 1);
    }
    const kmh = Math.round(Math.abs(speed) * 3.6);
    if (Math.abs(kmh - this.shownSpeed) >= 2 || (kmh === 0 && this.shownSpeed !== 0)) this.speed.data = String((this.shownSpeed = kmh));
    const bars = Math.floor(gauge * CHEVRONS + 0.001);
    if (bars !== this.shownBars) {
      this.shownBars = bars;
      for (let i = 0; i < CHEVRONS; i++) this.bars[i].classList.toggle('on', i < bars);
    }
    if (bottles !== this.shownBottles) {
      this.shownBottles = bottles;
      this.bottles.forEach((b, i) => b.classList.toggle('on', i < bottles));
    }
    if (cue !== this.shownCue) this.cue.hidden = !(this.shownCue = cue);
    const close = closeMs > 0 ? Math.ceil(closeMs / 1000) : -1;
    if (close !== this.shownClose) {
      this.shownClose = close;
      this.close.hidden = close < 0;
      this.close.textContent = `Còn ${close} giây`;
    }
    if (this.noteUntil && performance.now() > this.noteUntil) {
      this.noteUntil = 0;
      this.note.textContent = '';
    }
  }
}
