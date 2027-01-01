import { noInput, type Input } from './sim/car';

/** `room` waits in a lobby. In `menu` and `room` the arrows belong to the page. `walk`: on foot. */
export type Mode = 'menu' | 'room' | 'race' | 'walk';
/** `yes` and `no` answer a question on the road; from `talk` on they are for whoever walks. */
export type Command = 'ready' | 'back' | 'pause' | 'yes' | 'no' | 'talk' | 'wave' | 'dance' | 'places' | 'mic' | 'view';

/** Everything that is either on or off. */
type Control = Exclude<keyof Input, 'turn'>;

const BINDINGS: Record<string, Control> = {
  ArrowUp: 'gas',
  ArrowDown: 'brake',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ShiftLeft: 'drift',
  ShiftRight: 'drift',
  ControlLeft: 'nitro',
  ControlRight: 'nitro',
  // macOS keeps Ctrl + ← / → for itself.
  Space: 'nitro',
  KeyW: 'mini',
  KeyR: 'reset',
  KeyH: 'horn',
};
/** Held to look back: that is no matter of the vehicle. */
const BACK = 'KeyB';
const OPPOSITE: Partial<Record<Control, Control>> = { left: 'right', right: 'left', gas: 'brake', brake: 'gas' };
const FIELDS = [...new Set(Object.values(BINDINGS))];

/** Where somebody on foot is to go, seen from the camera: each -1 to 1. */
export interface Walk {
  right: number;
  on: number;
  run: boolean;
  leap: boolean;
}

/** On foot: what is held, */
const STEPS: Record<string, 'on' | 'back' | 'left' | 'right' | 'run' | 'leap'> = {
  ArrowUp: 'on', KeyW: 'on', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'leap',
};
/** and what is pressed once. */
const DEEDS: Record<string, Command> = { KeyE: 'talk', Enter: 'talk', NumpadEnter: 'talk', KeyF: 'wave', KeyG: 'dance', KeyM: 'places', Escape: 'pause' };
/** A stick pushed so far means running. */
const ALL_THE_WAY = 0.92;

const isField = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * Turns the keyboard into car controls and a few commands. Touch buttons use `press` and `release` with the same key
 * codes, so there is one set of rules.
 */
export class Keys {
  readonly input: Input = noInput();
  readonly walk: Walk = { right: 0, on: 0, run: false, leap: false };
  private readonly thumb = { right: 0, on: 0 };
  onCommand: (command: Command) => void = () => {};
  /** A number key, from 0; not for the menu. */
  onEmote: (n: number) => void = () => {};
  /** In an online race a reload would give up the seat. */
  online = false;

  /** The driver looks back. */
  behind = false;
  /** Keys that are down, whoever they belong to right now. */
  private readonly touched = new Set<string>();
  /** Keys held, oldest first. */
  private held: string[] = [];
  private current: Mode = 'menu';

  get mode(): Mode {
    return this.current;
  }

  set mode(mode: Mode) {
    this.current = mode;
    this.releaseAll();
  }

  attach(target: Window): () => void {
    const down = (e: KeyboardEvent): void => this.down(e);
    const up = (e: KeyboardEvent): void => {
      this.touched.delete(e.code);
      this.release(e.code);
    };
    const free = (): void => {
      this.touched.clear();
      this.releaseAll();
    };
    const hidden = (): void => {
      if (target.document.hidden) free();
    };
    // N2O and then the small boost is Ctrl + W, which closes the tab, and no page may stop that. It may have the browser ask, though.
    const leave = (e: Event): void => {
      if (this.held.some((code) => code.startsWith('Control'))) e.preventDefault();
    };
    target.addEventListener('keydown', down);
    target.addEventListener('keyup', up);
    target.addEventListener('blur', free);
    target.addEventListener('beforeunload', leave);
    target.document.addEventListener('visibilitychange', hidden);
    return () => {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', free);
      target.removeEventListener('beforeunload', leave);
      target.document.removeEventListener('visibilitychange', hidden);
    };
  }

  private down(e: KeyboardEvent): void {
    const { code } = e;
    this.touched.add(code);
    const racing = this.current === 'race';
    if (racing && code === 'KeyC' && !e.metaKey) {
      e.preventDefault();
      if (!e.repeat) this.onCommand('view');
      return;
    }
    if (racing && (BINDINGS[code] || code === BACK)) {
      // Whatever else is held: Ctrl + R has to reset the car, not reload the page.
      e.preventDefault();
      if (!e.repeat) this.press(code);
      return;
    }
    if (this.current === 'walk' && !e.ctrlKey && !e.altKey && !e.metaKey && (STEPS[code] || DEEDS[code])) {
      e.preventDefault();
      if (e.repeat) return;
      if (STEPS[code]) this.press(code);
      else this.onCommand(DEEDS[code]);
      return;
    }
    const digit = /^(?:Digit|Numpad)([1-8])$/.exec(code);
    if (digit && this.current !== 'menu' && !e.ctrlKey && !e.altKey && !e.metaKey && !isField(e.target)) {
      if (!e.repeat) this.onEmote(Number(digit[1]) - 1);
    } else if (code === 'KeyV' && (this.current === 'room' || (racing && this.online)) && !e.ctrlKey && !e.altKey && !e.metaKey && !isField(e.target)) {
      if (!e.repeat) this.onCommand('mic');
    } else if (code === 'F5' && !e.ctrlKey && !e.shiftKey) {
      if (this.current !== 'room' && !(racing && this.online)) return;
      e.preventDefault();
      if (this.current === 'room' && !e.repeat) this.onCommand('ready');
    } else if (code === 'Backspace' && !isField(e.target)) {
      e.preventDefault();
      if (!e.repeat) this.onCommand(racing ? 'no' : 'back');
    } else if ((code === 'Enter' || code === 'NumpadEnter') && racing) {
      e.preventDefault();
      if (!e.repeat) this.onCommand('yes');
    } else if (code === 'Escape' && racing) {
      e.preventDefault();
      if (!e.repeat) this.onCommand('pause');
    }
  }

  press(code: string): void {
    const known = this.current === 'race' ? BINDINGS[code] || code === BACK : this.current === 'walk' && STEPS[code];
    if (!known || this.held.includes(code)) return;
    this.held.push(code);
    this.refresh();
  }

  /** Whatever is still held down counts at once: the road goes on behind a gate. */
  resume(): void {
    for (const code of this.touched) this.press(code);
  }

  release(code: string): void {
    const at = this.held.indexOf(code);
    if (at < 0) return;
    this.held.splice(at, 1);
    this.refresh();
  }

  /** The steering wheel on a touch screen: 1 all the way to the left, -1 to the right. */
  steer(turn: number): void {
    this.input.turn = this.current === 'race' ? turn : 0;
  }

  /** The stick on a touch screen: each -1 to 1. */
  stick(right: number, on: number): void {
    const still = this.current !== 'walk';
    this.thumb.right = still ? 0 : right;
    this.thumb.on = still ? 0 : on;
    this.refresh();
  }

  releaseAll(): void {
    this.held = [];
    this.thumb.right = this.thumb.on = 0;
    this.input.turn = 0;
    this.refresh();
  }

  /** Of two opposite controls the one pressed last counts. */
  private refresh(): void {
    for (const f of FIELDS) this.input[f] = false;
    this.behind = this.current === 'race' && this.held.includes(BACK);
    if (this.current === 'walk') return this.go();
    for (const code of this.held) {
      const field = BINDINGS[code];
      if (!field) continue;
      const against = OPPOSITE[field];
      if (against) this.input[against] = false;
      this.input[field] = true;
    }
    this.go();
  }

  private go(): void {
    const { walk, thumb, held, current } = this;
    walk.right = thumb.right;
    walk.on = thumb.on;
    walk.run = Math.hypot(thumb.right, thumb.on) > ALL_THE_WAY;
    walk.leap = false;
    if (current !== 'walk') return;
    for (const code of held) {
      const way = STEPS[code];
      if (way === 'on') walk.on = 1;
      else if (way === 'back') walk.on = -1;
      else if (way === 'right') walk.right = 1;
      else if (way === 'left') walk.right = -1;
      else walk[way] = true;
    }
  }
}
