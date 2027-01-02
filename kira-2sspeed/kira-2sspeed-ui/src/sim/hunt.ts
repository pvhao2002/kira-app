import type { Racer } from './race';

/** Whoever begins to catch the others stands still that long after GO. */
export const HELD_MS = 3000;
/** Somebody who has just been caught, or let off, cannot catch yet. */
export const REST_MS = 1500;
/** How much faster the one who catches is, so that it is worth running. */
export const ZEAL = 1.08;
/** For getting home, and for everybody caught. */
export const [HOME, CATCH] = [5, 2];
/** Metres along, across and above in which somebody is caught: a little more than two vehicles that touch. */
const [ALONG, ACROSS, ABOVE] = [5.2, 2.6, 2.5];
/** Metres at which a computer driver goes for the lane of the one in front, and at which it waits for one behind. */
const [AIM, WAIT] = [70, 400];

interface Place {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** A computer driver, as far as this goes. */
interface Hunter {
  d: number;
  hunt: number | null;
  patient: boolean;
}

/** The service has the same: `race/Frames.java`. */
export function reaches(by: Place, other: Place): boolean {
  const [dx, dz] = [other.x - by.x, other.z - by.z];
  const [sin, cos] = [Math.sin(by.yaw), Math.cos(by.yaw)];
  const along = (dx * sin + dz * cos) / ALONG;
  const across = (dx * cos - dz * sin) / ACROSS;
  return along * along + across * across < 1 && Math.abs(other.y - by.y) < ABOVE;
}

/** One catches the others, and whoever is caught helps. In a room the service is the referee (`race/Room.java`) and this only follows. */
export class Hunt {
  readonly catches: number[];
  /** Who has caught the last one. */
  by = -1;

  /** `first`: who begins, as a place in `racers`. */
  constructor(readonly racers: readonly Racer[], first: number) {
    this.catches = racers.map(() => 0);
    if (racers[first]) racers[first].hunting = 0;
  }

  hunts(n: number): boolean {
    return this.racers[n].hunting !== undefined;
  }

  /** Neither caught nor home. */
  runs(n: number): boolean {
    return !this.hunts(n) && this.racers[n].finishMs === null;
  }

  get running(): number {
    let n = 0;
    for (let i = 0; i < this.racers.length; i++) if (this.runs(i)) n++;
    return n;
  }

  get hunting(): number {
    let n = 0;
    for (let i = 0; i < this.racers.length; i++) if (this.hunts(i)) n++;
    return n;
  }

  /** `who` has been caught by `by`. */
  take(who: number, by: number, ms: number): void {
    const r = this.racers[who];
    if (!r || this.hunts(who)) return;
    r.hunting = ms;
    r.finishMs = null;
    this.by = by;
    if (by >= 0) this.catches[by]++;
  }

  /** As the referee: who is caught now, or -1. */
  step(raceMs: number, all: readonly Place[]): number {
    const { racers } = this;
    for (let by = 0; by < racers.length; by++) {
      const from = racers[by].hunting;
      if (from === undefined || raceMs < (from || HELD_MS) + REST_MS) continue;
      for (let who = 0; who < racers.length; who++) {
        if (!this.runs(who) || !reaches(all[by], all[who])) continue;
        this.take(who, by, raceMs);
        return who;
      }
    }
    return -1;
  }

  /** Writes down what everybody has so far, for `Race`. */
  count(): void {
    const { racers, catches } = this;
    for (let n = 0; n < racers.length; n++) racers[n].score = catches[n] * CATCH + (racers[n].finishMs === null ? 0 : HOME);
  }

  /** Tells the computer drivers who catch which lane to take, and to wait when everybody is behind them. */
  lead(all: readonly { progress: number; d: number }[], bots: readonly (Hunter | null)[], span: number): void {
    for (let n = 0; n < all.length; n++) {
      const me = bots[n];
      if (!me || !this.hunts(n)) continue;
      let [least, behind, ahead] = [AIM, Infinity, false];
      me.hunt = NaN;
      for (let i = 0; i < all.length; i++) {
        if (!this.runs(i)) continue;
        const gap = (all[i].progress - all[n].progress) * span;
        if (gap > -3) ahead = true;
        else behind = Math.min(behind, -gap);
        if (gap > -3 && gap < least) [least, me.hunt] = [gap, all[i].d];
      }
      me.patient = !ahead && behind < WAIT;
    }
  }
}
