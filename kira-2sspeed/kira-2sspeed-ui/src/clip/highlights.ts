import type { Pose } from '../sim/car';
import type { Track } from '../sim/track';
import { Moments } from './moments';
import { Tape } from './tape';

/** Everything a film of the best moment needs. */
export interface Clip {
  tape: Tape;
  /** Number of the vehicle it is about. */
  own: number;
  /** Race time of the moment, and what to call it. */
  peak: number;
  words: string;
}

/** How much is still wanted after the moment. */
const AFTERMATH_MS = 4400;

/** Looks on during a race and keeps the few seconds worth showing. */
export class Highlights {
  private readonly tape: Tape;
  private readonly moments: Moments;
  private readonly gaps: number[] = [];
  private until: number | null = null;

  constructor(track: Track, private readonly bodies: readonly (Pose & { progress: number })[], private readonly own: number, private readonly gone: (n: number) => boolean, name: (n: number) => string) {
    this.tape = new Tape(track, bodies.length);
    this.moments = new Moments(name);
    this.span = track.span;
  }

  private readonly span: number;

  /** Something the rules of this race know about; a second of drifting is worth 1. */
  hit(heat: number, words: string): void {
    this.moments.hit(heat, words);
  }

  /** Once per picture until the own race is over, and a little longer. */
  note(ms: number, dt: number): void {
    const { tape, bodies, own, gaps, gone, span } = this;
    const me = bodies[own];
    for (let n = 0; n < bodies.length; n++) gaps[n] = n === own || gone(n) ? NaN : (me.progress - bodies[n].progress) * span;
    tape.note(ms, bodies, gone);
    if (this.moments.note(ms, dt, me, gaps)) this.until = ms + AFTERMATH_MS;
    if (this.until !== null && ms >= this.until) this.keep();
  }

  private keep(): void {
    this.tape.keep();
    this.until = null;
  }

  /** What there is to show, once the race is over. */
  get clip(): Clip | null {
    if (this.until !== null) this.keep();
    const { best } = this.moments;
    return best && this.tape.kept ? { tape: this.tape, own: this.own, peak: best.ms, words: best.words } : null;
  }
}
