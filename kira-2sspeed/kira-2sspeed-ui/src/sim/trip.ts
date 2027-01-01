import { clamp } from './math';
import { distance } from './places';
import { metres, sample, type Track } from './track';

/** Where a vehicle has to stand so that somebody can get on or off. */
export interface Stop {
  /** Metres along the road and right of its middle. */
  s: number;
  d: number;
  x: number;
  y: number;
  z: number;
  /** The way the road goes there. */
  yaw: number;
}

/** From the edge of the road to the middle of the stop. */
const OFF = 2.6;
/** Half of its length and of its width, and how slowly one has to roll. */
export const LONG = 6;
export const WIDE = 3.4;
const SLOW = 3;
/** Whoever has gone past by less than this has missed it; on a loop further on it lies ahead again. */
const MISSED = 300;

export function stopAt(t: Track, s: number): Stop {
  const at = metres(t, s);
  const i = sample(t, Math.round(at / t.ds));
  const d = t.hw[i] - OFF;
  return { s: at, d, x: t.x[i] - t.tz[i] * d, y: t.y[i], z: t.z[i] + t.tx[i] * d, yaw: Math.atan2(t.tx[i], t.tz[i]) };
}

/** Metres still to go, negative once it was missed. */
export function ahead(t: Track, s: number, stop: Pick<Stop, 's'>): number {
  if (t.open) return stop.s - s;
  const m = distance(t, s, stop.s);
  return m > t.length - MISSED ? m - t.length : m;
}

export const stands = (t: Track, car: { s: number; d: number; speed: number }, stop: Stop): boolean =>
  Math.abs(ahead(t, car.s, stop)) < LONG && Math.abs(car.d - stop.d) < WIDE && Math.abs(car.speed) < SLOW;

/** In this order, also as numbers on the line to somebody else. */
export const PHASES = ['coming', 'boarding', 'riding', 'leaving', 'done'] as const;
export type Phase = (typeof PHASES)[number];

/** Seconds to put on a helmet and get on, and to get off. */
export const BOARD = 2.6;
export const LEAVE = 1.6;
/** Between two bumps that count. */
const AGAIN = 0.5;
/** How much of a meal a bump spills, and a second of sliding. */
export const [SPLASH, SLOSH] = [0.14, 0.035];

/** What has happened on the way so far. */
export interface Since {
  seconds: number;
  walls: number;
  spilt: number;
}

/** For a trip over several streets, the part on one of them. */
export interface Part {
  /** It ends at this gate, and goes on behind it. */
  gate?: Stop | null;
  /** Of the whole way, if that is longer. */
  metres?: number;
  /** It has begun on another street. */
  since?: Since;
}

/** One ride, from the moment a driver has taken it. */
export class Trip {
  phase: Phase = 'coming';
  /** Seconds in this phase, and on the way with the passenger. */
  since = 0;
  seconds = 0;
  walls = 0;
  /** Share of a meal that is gone. */
  spilt = 0;
  readonly metres: number;
  readonly pick: Stop;
  readonly drop: Stop;
  private bumped = -1;

  private readonly gate: Stop | null;

  constructor(private readonly track: Track, from: number, to: number, { gate = null, metres, since }: Part = {}) {
    this.pick = stopAt(track, from);
    this.drop = stopAt(track, to);
    this.gate = gate;
    this.metres = metres ?? distance(track, from, to);
    if (since) Object.assign(this, since, { phase: 'riding' });
  }

  /** Where the vehicle has to go next. */
  get target(): Stop | null {
    return this.phase === 'coming' || this.phase === 'boarding' ? this.pick : this.phase === 'riding' || this.phase === 'leaving' ? (this.gate ?? this.drop) : null;
  }

  /** Something was hit. */
  bump(): void {
    if (this.phase !== 'riding' || this.seconds < this.bumped + AGAIN) return;
    this.bumped = this.seconds;
    this.walls++;
    this.spill(SPLASH);
  }

  /** Seconds of sliding round a bend. */
  slide(dt: number): void {
    if (this.phase === 'riding') this.spill(dt * SLOSH);
  }

  private spill(share: number): void {
    this.spilt = clamp(this.spilt + share, 0, 1);
  }

  go(phase: Phase): Phase {
    this.phase = phase;
    this.since = 0;
    return phase;
  }

  /** Lets time go by. All there is to do when somebody else tells the next phase. */
  pass(dt: number): void {
    this.since += dt;
    if (this.phase === 'riding') this.seconds += dt;
  }

  /** Tells when the next phase begins. */
  step(dt: number, car: { s: number; d: number; speed: number }): Phase | null {
    this.pass(dt);
    const { target } = this;
    const there = target !== null && stands(this.track, car, target);
    switch (this.phase) {
      case 'coming': return there ? this.go('boarding') : null;
      case 'boarding': return this.since >= BOARD ? this.go('riding') : null;
      case 'riding': return there && !this.gate ? this.go('leaving') : null;
      case 'leaving': return this.since >= LEAVE ? this.go('done') : null;
      case 'done': return null;
    }
  }
}
