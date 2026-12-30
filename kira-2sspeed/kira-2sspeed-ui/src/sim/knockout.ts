import type { Racer } from './race';

/** The last one at every mark is out; the last two race for the finish. */
export class Knockout {
  /** Where they are, in laps. */
  readonly marks: readonly number[];
  private at = 0;

  constructor(laps: number, field: number) {
    this.marks = Array.from({ length: Math.max(0, field - 2) }, (_, k) => (laps * (k + 1)) / (field - 1));
  }

  /** The mark that comes next; null when only the finish is left. */
  get next(): number | null {
    return this.marks[this.at] ?? null;
  }

  /** How many of them are behind. */
  get passed(): number {
    return this.at;
  }

  /** Somebody else decides who is out: only counts them. */
  follow(racers: readonly Racer[]): void {
    this.at = 0;
    for (const r of racers) if (r.out !== undefined) this.at++;
  }

  /** `order`: best first, those who are out at the end. Returns who has just been taken out. */
  update(order: readonly Racer[], raceMs: number): Racer | null {
    const mark = this.next;
    if (mark === null) return null;
    let last = order.length - 1;
    while (last > 0 && order[last].out !== undefined) last--;
    if (last < 1 || order[last - 1].progress < mark) return null;
    this.at++;
    order[last].out = raceMs;
    return order[last];
  }
}
