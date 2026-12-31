/** Races of a cup; 1 is a single race and none. The service has the same: `race/Rooms.java`. */
export const CUPS = [1, 3, 4, 5] as const;
/** For the places in one of them: `race/Room.java`. */
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** Coins for every leg, for the first three of a cup. */
const PRIZES = [200, 130, 70];

export interface Score {
  slot: number;
  name: string;
  points: number;
  /** Those of the race that is over just now. */
  won: number;
}

/** After `leg` of `legs` races, the best first. */
export interface Standing {
  leg: number;
  legs: number;
  table: Score[];
}

interface Row {
  slot: number;
  name: string;
  ms: number | null;
  out?: boolean;
}

/** Against computer drivers. Among friends the service keeps the points. */
export class Cup {
  leg = 0;
  /** The same drivers are as good in every race of it. */
  readonly seed = Math.floor(Math.random() * 1e9);
  private readonly sums = new Map<number, number>();

  constructor(readonly legs: number) {}

  points(slot: number): number {
    return this.sums.get(slot) ?? 0;
  }

  get over(): boolean {
    return this.leg >= this.legs;
  }

  /** Level on points, the last race decides. */
  add(rows: readonly Row[]): Standing {
    this.leg++;
    const table = rows.map(({ slot, name, ms, out }, i): Score => {
      const won = ms !== null || out ? (POINTS[i] ?? 0) : 0;
      const points = this.points(slot) + won;
      this.sums.set(slot, points);
      return { slot, name, points, won };
    });
    return { leg: this.leg, legs: this.legs, table: table.sort((a, b) => b.points - a.points) };
  }
}

export const prize = (rank: number, legs: number, online: boolean): number => Math.round((PRIZES[rank - 1] ?? 0) * legs * (online ? 1.5 : 1));
