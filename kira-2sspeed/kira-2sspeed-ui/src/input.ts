import { noInput, type Input } from './sim/car';

/** `room` waits in a lobby. In `menu` and `room` the arrows belong to the page. */
export type Mode = 'menu' | 'room' | 'race';
/** `yes` and `no` answer a question on the road. */
export type Command = 'ready' | 'back' | 'pause' | 'yes' | 'no';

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
};
const OPPOSITE: Partial<Record<Control, Control>> = { left: 'right', right: 'left', gas: 'brake', brake: 'gas' };
const FIELDS = [...new Set(Object.values(BINDINGS))];

const isField = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * Turns the keyboard into car controls and a few commands. Touch buttons use `press` and `release` with the same key
 * codes, so there is one set of rules.
 */
export class Keys {
  readonly input: Input = noInput();
  onCommand: (command: Command) => void = () => {};
  /** A number key, from 0; not for the menu. */
  onEmote: (n: number) => void = () => {};
  /** In an online race a reload would give up the seat. */
  online = false;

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
    const up = (e: KeyboardEvent): void => this.release(e.code);
    const free = (): void => this.releaseAll();
    const hidden = (): void => {
      if (target.document.hidden) this.releaseAll();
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
    const racing = this.current === 'race';
    if (racing && BINDINGS[code]) {
      // Whatever else is held: Ctrl + R has to reset the car, not reload the page.
      e.preventDefault();
      if (!e.repeat) this.press(code);
      return;
    }
    const digit = /^(?:Digit|Numpad)([1-8])$/.exec(code);
    if (digit && this.current !== 'menu' && !e.ctrlKey && !e.altKey && !e.metaKey && !isField(e.target)) {
      if (!e.repeat) this.onEmote(Number(digit[1]) - 1);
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
    if (this.current !== 'race' || !BINDINGS[code] || this.held.includes(code)) return;
    this.held.push(code);
    this.refresh();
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

  releaseAll(): void {
    this.held = [];
    this.input.turn = 0;
    this.refresh();
  }

  /** Of two opposite controls the one pressed last counts. */
  private refresh(): void {
    for (const f of FIELDS) this.input[f] = false;
    for (const code of this.held) {
      const field = BINDINGS[code];
      const against = OPPOSITE[field];
      if (against) this.input[against] = false;
      this.input[field] = true;
    }
  }
}
