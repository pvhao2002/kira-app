import { clamp } from './sim/math';

/** Longest step of the physics, seconds. */
export const MAX_STEP = 1 / 120;
/** Longest stretch made up for in one frame. What a sleeping tab missed is gone. */
const MAX_FRAME = 0.1;

/**
 * Cuts the time between two frames into equal physics steps and draws once. The steps end exactly at the frame, so
 * the car is drawn where it is now: nothing to interpolate, no step of delay, no judder when 60 does not divide 120.
 */
export class Loop {
  private last = -1;

  constructor(
    /** `left`: seconds of this frame still to come after the step. */
    private readonly step: (dt: number, left: number) => void,
    private readonly draw: (dt: number) => void,
  ) {}

  /** The next frame starts counting afresh. */
  reset(): void {
    this.last = -1;
  }

  /** `now` in milliseconds, as requestAnimationFrame passes it. */
  frame(now: number): void {
    const dt = this.last < 0 ? 0 : clamp((now - this.last) / 1000, 0, MAX_FRAME);
    this.last = now;
    const n = Math.ceil(dt / MAX_STEP - 1e-6);
    for (let i = n - 1; i >= 0; i--) this.step(dt / n, (dt / n) * i);
    this.draw(dt);
  }
}
