/** Seconds without a drift until the chain is banked. */
export const BANK = 2;
/** The most a chain multiplies by. */
export const CHAIN = 5;
/** Points for a metre that goes entirely sideways. */
export const POINTS = 10;
/** Seconds a drift has to last to count as one more of the chain. */
const LEAST = 0.5;

export interface Slide {
  drifting: boolean;
  speed: number;
  /** Radians between where it points and where it goes. */
  slip: number;
  /** 1 along the road, −1 against it. */
  forward: number;
}

/**
 * Drift points. A chain grows for as long as one drift follows the other; what is in it counts only once it is banked,
 * and a wall takes it away. The service works out from the path how many there can be at most: `store/Run.java`.
 */
export class Score {
  total = 0;
  /** Not banked yet. */
  chain = 0;
  times = 1;
  /** Seconds until it is banked, for the bar. */
  left = 0;
  /** Drifts of this chain that have counted, and how long this one lasts. */
  private links = 0;
  private lasts = 0;

  /** Points that were banked just now. */
  step(dt: number, car: Slide): number {
    if (car.drifting) {
      const before = this.lasts;
      this.lasts += dt;
      if (before < LEAST && this.lasts >= LEAST) this.times = Math.min(CHAIN, ++this.links);
      this.chain += POINTS * Math.max(0, car.speed * car.forward) * dt * Math.abs(Math.sin(car.slip)) * this.times;
      this.left = BANK;
      return 0;
    }
    this.lasts = 0;
    if (this.left <= 0) return 0;
    this.left -= dt;
    return this.left <= 0 ? this.finish() : 0;
  }

  /** Banks what there is. */
  finish(): number {
    const { chain } = this;
    this.total += chain;
    this.drop();
    return chain;
  }

  /** A wall. Tells what is gone. */
  hit(): number {
    const { chain } = this;
    this.drop();
    return chain;
  }

  private drop(): void {
    this.chain = this.left = this.links = this.lasts = 0;
    this.times = 1;
  }
}
