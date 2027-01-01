import { clamp } from './math';

/** Seconds from one beep to the next while the button is held, and how long a tap is told to the others. */
const AGAIN = 0.36;
export const TAP = 0.15;
/** Metres at which a horn is no longer heard. */
const AFAR = 110;

/** Everybody's horn: a tap is one beep, and holding it beeps on. */
export class Horns {
  private readonly wait: Float32Array;
  private readonly held: Uint8Array;

  constructor(count: number) {
    this.wait = new Float32Array(count);
    this.held = new Uint8Array(count);
  }

  /** True when number `n` is to be heard now. */
  step(n: number, on: boolean, dt: number): boolean {
    const { wait, held } = this;
    wait[n] -= dt;
    const sounds = on && (!held[n] || wait[n] <= 0);
    held[n] = Number(on);
    if (sounds) wait[n] = AGAIN;
    return sounds;
  }
}

/** 1 right here, 0 out of earshot. */
export const loudness = (metres: number): number => clamp(1 - metres / AFAR, 0, 1) ** 2;

interface Place {
  s: number;
  d: number;
  speed: number;
}

/** Whether the first one is stuck right behind the second, who is in no hurry. `length`: metres of a lap. */
export function blocked(me: Place, other: Place, length: number): boolean {
  const gap = (((other.s - me.s) % length) + length) % length;
  return gap > 2 && gap < 12 && Math.abs(me.d - other.d) < 1.7 && me.speed > other.speed + 3;
}
