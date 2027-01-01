import type { Command, Keys, Mode } from './input';

/** What the browser tells about a pad, as far as it matters here. */
export interface PadState {
  connected: boolean;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

/** In the menus: an arrow key, the button that has the keyboard, and the way back. `look` is for the camera, in pixels as by a finger. */
export interface PadHooks {
  way(key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'): void;
  yes(): void;
  back(): void;
  look(x: number, y: number): void;
}

/** Buttons by their number in the standard layout: A B X Y, LB RB, LT RT, Select Start, both sticks, the cross. */
const DRIVE: Record<number, string> = { 7: 'ArrowUp', 6: 'ArrowDown', 0: 'ShiftLeft', 5: 'ShiftRight', 2: 'ControlLeft', 4: 'ControlRight', 1: 'KeyW', 8: 'KeyR', 3: 'KeyH', 14: 'ArrowLeft', 15: 'ArrowRight' };
const WALK: Record<number, string> = { 0: 'Space', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
const HOLD: Partial<Record<Mode, Record<number, string>>> = { race: DRIVE, walk: WALK };
const ONCE: Record<Mode, Record<number, Command>> = {
  race: { 11: 'view', 9: 'pause', 12: 'yes', 13: 'no' },
  walk: { 2: 'talk', 3: 'wave', 1: 'dance', 8: 'places', 9: 'pause' },
  room: { 9: 'ready' },
  menu: {},
};
const CROSS = { 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' } as const;

/** A stick that nobody touches is never quite in the middle. */
const REST = 0.14;
/** From here on a stick counts as a push in the menus. */
const PUSH = 0.6;
/** Seconds until a push that is held goes on, and between two steps of it then. */
const [AGAIN, NEXT] = [0.4, 0.13];
/** Pixels a second the camera is turned with the stick all the way. */
const TURN = 620;

const ease = (v: number | undefined): number => {
  const far = Math.abs(v ?? 0);
  return far < REST ? 0 : Math.sign(v!) * Math.min(1, (far - REST) / (1 - REST - 0.04));
};

/** A game pad. It presses the same keys as everybody else, so there is one set of rules. */
export class Pad {
  /** Somebody has pressed something on it. */
  used = false;
  private readonly down = new Set<number>();
  /** Held since before the page or the race began; they count once they have been let go. */
  private readonly stale = new Set<number>();
  private mode: Mode = 'menu';
  private steering = false;
  private back = false;
  private way: (typeof CROSS)[keyof typeof CROSS] | null = null;
  private wait = 0;

  constructor(private readonly keys: Keys, private readonly hooks: PadHooks) {}

  /** Once per picture, with `navigator.getGamepads()`. */
  step(pads: readonly (PadState | null)[], dt: number): void {
    let pad: PadState | null = null;
    for (const p of pads) if (p?.connected && !pad) pad = p;
    const { keys, down, stale } = this;
    if (keys.mode !== this.mode) {
      this.mode = keys.mode;
      // The triggers left no menu.
      for (const n of down) if (n !== 6 && n !== 7) stale.add(n);
      this.way = null;
    }
    const { mode } = this;
    const hold = HOLD[mode];
    for (let n = 0; n < 16; n++) {
      const b = pad?.buttons[n];
      const on = b !== undefined && (b.pressed || b.value > 0.3);
      const fresh = on && !down.has(n);
      if (fresh) this.used = true;
      if (!on) {
        if (down.delete(n) && !stale.delete(n) && hold?.[n]) keys.release(hold[n]);
        continue;
      }
      down.add(n);
      if (stale.has(n)) continue;
      // Every time: something else may have let go of all keys.
      if (hold?.[n]) keys.press(hold[n]);
      if (!fresh) continue;
      const command = ONCE[mode][n];
      if (command) keys.onCommand(command);
      else if (!hold && n === 0) this.hooks.yes();
      else if (!hold && n === 1) this.hooks.back();
    }
    const x = ease(pad?.axes[0]);
    const y = ease(pad?.axes[1]);
    if (!hold) {
      this.steering = false;
      return this.roam(x, y, dt);
    }
    if (x || y || this.steering) {
      if (mode === 'race') keys.steer(0 - x);
      else keys.stick(x, 0 - y);
      this.steering = x !== 0 || y !== 0;
    }
    const [lx, ly] = [ease(pad?.axes[2]), ease(pad?.axes[3])];
    // Pulled towards oneself, and not only turned past there.
    const back = mode === 'race' && ly > PUSH && Math.abs(lx) < PUSH;
    if (back) keys.press('KeyB');
    else if (this.back) keys.release('KeyB');
    this.back = back;
    if (lx || ly) this.hooks.look(-lx * TURN * dt, -ly * TURN * dt);
  }

  private roam(x: number, y: number, dt: number): void {
    const { down } = this;
    let way: (typeof CROSS)[keyof typeof CROSS] | null = null;
    for (const n of [12, 13, 14, 15] as const) if (down.has(n) && !this.stale.has(n)) way = CROSS[n];
    if (!way && Math.max(Math.abs(x), Math.abs(y)) > PUSH) way = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'ArrowRight' : 'ArrowLeft') : y > 0 ? 'ArrowDown' : 'ArrowUp';
    if (way !== this.way) {
      this.way = way;
      this.wait = AGAIN;
      if (way) {
        this.used = true;
        this.hooks.way(way);
      }
    } else if (way && (this.wait -= dt) <= 0) {
      this.wait = NEXT;
      this.hooks.way(way);
    }
  }
}
