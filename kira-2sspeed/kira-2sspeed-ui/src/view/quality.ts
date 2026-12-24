import type { QualityChoice } from '../shop/profile';

export interface Step {
  /** Most pixels drawn per frame. */
  pixels: number;
  /** 2 full, 1 less, 0 bare: scenery, car paint, smoke. Takes effect when a map is built. */
  detail: number;
  /** View distance as a share of the map's own. */
  far: number;
}

/** Best first. */
export const STEPS: readonly Step[] = [
  { pixels: 3_700_000, detail: 2, far: 1 },
  { pixels: 2_100_000, detail: 2, far: 1 },
  { pixels: 1_300_000, detail: 1, far: 0.9 },
  { pixels: 900_000, detail: 1, far: 0.75 },
  { pixels: 600_000, detail: 0, far: 0.65 },
  { pixels: 380_000, detail: 0, far: 0.55 },
];

export function startStep(choice: QualityChoice, phone: boolean): number {
  if (choice === 'auto') return phone ? 2 : 1;
  return { cao: 0, vua: 2, thap: 4 }[choice];
}

export function pixelRatio(width: number, height: number, dpr: number, step: number): number {
  return Math.min(dpr, Math.sqrt(STEPS[step].pixels / Math.max(1, width * height)));
}

const SLOW_FPS = 50;
const SLOW_WINDOWS = 3;
/** Seconds after a change that say nothing yet. */
const SETTLE = 2;
/** A step has to bring at least this much, or graphics are not what holds the game back. */
const WORTH_IT = 1.08;

/**
 * Watches the frame rate and lowers the quality when the machine cannot keep up. It never raises it: browsers cap the
 * frame rate at the screen's, so there is no telling how much is to spare, and going up and down would itself stutter.
 */
export class Governor {
  private frames = 0;
  private ms = 0;
  private slow = 0;
  private settle = 0;
  /** Frame rate before the last drop, to see whether it helped. */
  private before = 0;
  private sum = 0;

  constructor(
    public step: number,
    private pinned = false,
  ) {}

  /** Forget the current measurement: the tab was hidden or a map was loading. */
  pause(): void {
    this.frames = this.ms = this.slow = this.sum = 0;
  }

  /** Returns the new step when it changes, else null. */
  frame(ms: number): number | null {
    if (this.pinned || ms > 500) return null;
    this.frames++;
    this.ms += ms;
    if (this.ms < 1000) return null;
    const fps = (this.frames * 1000) / this.ms;
    this.frames = this.ms = 0;
    if (this.settle > 0) {
      this.settle--;
      return null;
    }
    if (fps >= SLOW_FPS) {
      this.slow = this.sum = this.before = 0;
      return null;
    }
    this.sum += fps;
    if (++this.slow < SLOW_WINDOWS) return null;
    const mean = this.sum / this.slow;
    this.slow = this.sum = 0;
    if (this.before > 0 && mean < this.before * WORTH_IT) {
      // Lowering changed nothing: the browser itself is holding the frame rate down.
      this.pinned = true;
      return --this.step;
    }
    if (this.step >= STEPS.length - 1) return null;
    this.before = mean;
    this.settle = SETTLE;
    return ++this.step;
  }
}
