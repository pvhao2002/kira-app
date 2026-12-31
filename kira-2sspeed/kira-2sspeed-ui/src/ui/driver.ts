import { DRIVERS, type Cue } from '../shop/drivers';
import { h } from './dom';
import { face } from './drivers';

/** Seconds in a slide before it counts: a flick of the wheel is none. */
const SLIDE = 0.35;
/** Seconds the frame stays lit after a slide, and after a boost pad or on reaching top speed. */
const AFTER_SLIDE = 0.25;
const MOMENT = 1.6;
/** Seconds a line can be read, from one line to the next, and before the same thing is worth another one. */
const LINE = 2.2;
const GAP = 3.5;
const AGAIN = 9;
/** The same after a line, for what cannot wait. */
const BREATH = 1;
/** Shares of the vehicle's top speed: reached, and slow enough to reach it anew. */
const TOP = 0.97;
const SLOW = 0.88;

/**
 * The driver in the corner of the race: a portrait that lights up when something happens and says a few words over the radio.
 * Runs every frame and touches the page only when it has something new to show.
 */
export class DriverFrame {
  readonly el: HTMLElement;
  private readonly line = h('p', { class: 'radio', hidden: true });
  private readonly lines: Record<Cue, readonly string[]>;
  private readonly turn: Partial<Record<Cue, number>> = {};
  private readonly last: Partial<Record<Cue, number>> = {};
  private clock = 0;
  private slide = 0;
  private slideUntil = 0;
  private padUntil = 0;
  private topUntil = 0;
  private fast = false;
  private saidAt = -GAP;
  private lit: Cue | null = null;

  constructor(who: number) {
    const { name, radio } = DRIVERS[who] ?? DRIVERS[0];
    this.lines = radio;
    this.el = h('div', { class: 'driver', 'data-who': who, 'aria-hidden': 'true' },
      this.line, h('i', { class: 'halo' }), h('span', { class: 'lens' }, face(who)), h('b', {}, name));
  }

  /** `pace` is the speed as a share of what the vehicle can do by itself. */
  update(dt: number, drifting: boolean, pad: boolean, pace: number): void {
    this.clock += dt;
    this.slide = drifting ? this.slide + dt : 0;
    if (this.slide >= SLIDE) {
      if (this.slide - dt < SLIDE) this.say('drift');
      this.slideUntil = this.clock + AFTER_SLIDE;
    }
    if (pad) {
      this.say('pad');
      this.padUntil = this.clock + MOMENT;
    }
    if (!this.fast && pace >= TOP) {
      this.say('top');
      this.topUntil = this.clock + MOMENT;
    }
    this.fast = pace >= (this.fast ? SLOW : TOP);
    if (!this.line.hidden && this.clock - this.saidAt > LINE) this.line.hidden = true;
    this.light(this.clock < this.padUntil ? 'pad' : this.clock < this.slideUntil ? 'drift' : this.clock < this.topUntil ? 'top' : null);
  }

  /** Something has happened in the race. */
  call(cue: Cue): void {
    this.say(cue, BREATH);
  }

  /** The race is over for this driver; their last word stays. */
  rest(word?: Cue): void {
    this.slide = this.slideUntil = this.padUntil = this.topUntil = 0;
    this.line.hidden = true;
    this.light(null);
    if (word) this.say(word, 0);
  }

  private say(cue: Cue, gap = GAP): void {
    if (this.clock - this.saidAt < gap || this.clock - (this.last[cue] ?? -AGAIN) < AGAIN) return;
    this.saidAt = this.last[cue] = this.clock;
    const lines = this.lines[cue];
    const n = this.turn[cue] ?? 0;
    this.turn[cue] = n + 1;
    this.line.textContent = lines[n % lines.length];
    this.line.hidden = false;
  }

  private light(cue: Cue | null): void {
    if (cue === this.lit) return;
    this.lit = cue;
    if (cue) this.el.dataset.on = cue;
    else delete this.el.dataset.on;
  }
}
