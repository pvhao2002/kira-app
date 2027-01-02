import type { Car, Input } from './car';
import { wrapAngle } from './math';
import { sample, type Track } from './track';

export interface Racer {
  slot: number;
  progress: number;
  /** Race time when the distance was done; null while driving. */
  finishMs: number | null;
  /** Race time at which this one was taken out of the race; unset while it is in it. */
  out?: number;
  /** Race time since which it catches the others instead, 0 from the start: it has no finish. */
  hunting?: number;
  /** Goes before everything else, where there are points for more than the place. */
  score?: number;
  /** Driven elsewhere: its finish is announced by the server, not measured here. */
  remote?: boolean;
}

/** Places in the row, first comers in the middle. */
const ROW = [3, 4, 2, 5, 1, 6, 0, 7];

/** Eight places side by side in one straight row. `s` is negative: metres before the line. */
export function gridSpot(index: number): { s: number; d: number } {
  return { s: -5, d: (ROW[index] - 3.5) * 2.7 };
}

/** After the finish: along the middle of the road at an easy pace, and to a halt before a road ends, each at a place of their own. */
export function homeward(car: Car, track: Track, place: number, keys: Input): void {
  const i = sample(track, car.i + Math.round(14 / track.ds));
  const off = wrapAngle(Math.atan2(track.x[i] - car.x, track.z[i] - car.z) - car.yaw);
  const left = track.open ? track.length - 14 - place * 7 - car.s : Infinity;
  const pace = Math.min(20, Math.sqrt(10 * Math.max(0, left)));
  keys.left = off > 0.04 && car.speed > 1;
  keys.right = off < -0.04 && car.speed > 1;
  keys.gas = car.speed < pace;
  keys.brake = car.speed > pace + (pace < 20 ? 0.6 : 4);
  keys.drift = keys.nitro = keys.mini = keys.reset = false;
}

/** Finishers by time, then everyone else by distance, then those who are out or caught, the last one first. */
const ahead = (a: Racer, b: Racer): boolean => {
  if (a.score !== b.score) return (a.score ?? 0) > (b.score ?? 0);
  if (a.finishMs !== null || b.finishMs !== null) return (a.finishMs ?? Infinity) < (b.finishMs ?? Infinity);
  if (a.out !== undefined || b.out !== undefined) return (a.out ?? Infinity) > (b.out ?? Infinity);
  if (a.hunting !== b.hunting) return (a.hunting ?? Infinity) > (b.hunting ?? Infinity);
  return a.progress > b.progress;
};

export class Race {
  /** Current order, best first. Re-sorted in place by `update`. */
  readonly order: Racer[];

  constructor(
    readonly laps: number,
    racers: Racer[],
  ) {
    this.order = [...racers];
  }

  get over(): boolean {
    return this.order.every((r) => r.finishMs !== null || r.out !== undefined || r.hunting !== undefined);
  }

  update(raceMs: number): void {
    const { order } = this;
    for (const r of order) {
      if (!r.remote && r.out === undefined && r.hunting === undefined && r.finishMs === null && r.progress >= this.laps) r.finishMs = raceMs;
    }
    // Insertion sort: the order barely changes between two frames, and nothing is allocated.
    for (let i = 1; i < order.length; i++) {
      const r = order[i];
      let j = i - 1;
      while (j >= 0 && ahead(r, order[j])) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = r;
    }
  }

  /** 1 for the leader. */
  rank(slot: number): number {
    for (let i = 0; i < this.order.length; i++) if (this.order[i].slot === slot) return i + 1;
    return this.order.length;
  }
}
