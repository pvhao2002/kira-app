import type { Racer } from './race';

/** Seconds a place has to last before it is worth a word. */
const HOLD = 0.8;

/** The player is first now, has passed somebody, or has been passed. */
export type Turn = 'lead' | 'pass' | 'lost';

/** Follows the player's place through a race and says when it has really changed. */
export class Story {
  private rank = 0;
  private next = 0;
  private held = 0;

  step(dt: number, rank: number): Turn | null {
    if (!this.rank) this.rank = rank;
    if (rank !== this.next) [this.next, this.held] = [rank, 0];
    this.held += dt;
    if (rank === this.rank || this.held < HOLD) return null;
    const turn = rank > this.rank ? 'lost' : rank === 1 ? 'lead' : 'pass';
    this.rank = rank;
    return turn;
  }
}

/** Nobody measures a gap at walking pace. */
const SLOWEST = 12;

/** Seconds to the next one in front, or for the first one, below zero, to the second. Null where there is nobody to catch or to flee from. */
export function gapOf(order: readonly Racer[], own: number, span: number, speed: number): { slot: number; seconds: number } | null {
  const at = order.findIndex((r) => r.slot === own);
  const other = order[at > 0 ? at - 1 : 1];
  if (at < 0 || !other || other.finishMs !== null || other.out !== undefined) return null;
  return { slot: other.slot, seconds: ((other.progress - order[at].progress) * span) / Math.max(SLOWEST, speed) };
}
