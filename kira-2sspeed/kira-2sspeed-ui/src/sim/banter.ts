import type { Racer } from './race';

/** Seconds between two remarks. */
const REST = 11;
/** Faces, as in `emotes.ts`: for whoever has been passed, and for whoever has passed the player. */
const BEATEN = [2, 3, 5];
const AHEAD = [0, 1, 6, 7];

/** What computer drivers have to say to the player when places change. */
export class Banter {
  private rank = 0;
  private rest = 0;

  constructor(private readonly own: number, private readonly random: () => number) {}

  step(dt: number, order: readonly Racer[]): { slot: number; n: number } | null {
    this.rest -= dt;
    let rank = 1;
    while (order[rank - 1].slot !== this.own) rank++;
    const before = this.rank;
    this.rank = rank;
    if (!before || rank === before || this.rest > 0 || this.random() > 0.6) return null;
    const passed = rank < before;
    const faces = passed ? BEATEN : AHEAD;
    this.rest = REST;
    return { slot: order[passed ? rank : rank - 2].slot, n: faces[Math.floor(this.random() * faces.length)] };
  }
}
