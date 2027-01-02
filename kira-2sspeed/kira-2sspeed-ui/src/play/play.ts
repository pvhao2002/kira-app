import type { Traffic } from '../sim/traffic';

/** The rules of one way to play, on top of driving. `Game` calls them. */
export interface Play {
  /** After every step of the own vehicle, up to 120 times a second. */
  step?(dt: number): void;
  /** Once per picture, when everyone has their place. */
  frame(dt: number): void;
  /** While the others drive the rest of the race unseen; `raceMs` is their time. */
  settle?(raceMs: number): void;
  /** What the player hears at their finish, instead of their place. */
  verdict?(): string;
  /** More about somebody in the table at the end. */
  caught?(slot: number): { caught: number | null; catches: number };
  /** What there is to show for it besides the time. */
  readonly points?: number;
  /** Everybody else on the road, for a film of it. */
  readonly crowd?: Traffic;
  dispose?(): void;
}
