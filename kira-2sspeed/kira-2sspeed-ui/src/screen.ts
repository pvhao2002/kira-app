/** A rectangle in the game's own pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * What the game is drawn on. While a phone is held upright the page lies on its side, so the game is always wide, even when the
 * phone's own rotation is locked. The game counts in its own pixels: x along the wide side, y down.
 */
export class Display {
  width = 1;
  height = 1;
  /** The page lies on its side. */
  turned = false;
  /** The page of this moment is for typing. */
  upright = false;
  /** Someone types, now or soon: the page stays as the phone is held, because the keyboard comes that way. */
  free = false;
  private el: HTMLElement | null = null;
  private phone = false;

  mount(el: HTMLElement, phone: boolean): void {
    this.el = el;
    this.phone = phone;
    this.fit();
  }

  /** Call when the window or the keyboard has changed. */
  fit(): void {
    const [w, h] = [Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)];
    const at = document.activeElement;
    this.free = this.upright || (at instanceof HTMLInputElement && at.type === 'text');
    this.turned = this.phone && h > w && !this.free;
    [this.width, this.height] = this.turned ? [h, w] : [w, h];
    document.documentElement.classList.toggle('turned', this.turned);
    if (!this.el) return;
    const { style } = this.el;
    style.width = `${this.width}px`;
    style.height = `${this.height}px`;
    style.transform = this.turned ? `translateX(${w}px) rotate(90deg)` : '';
  }

  /** From a place on the glass, as events tell it, to one in the game. */
  at(x: number, y: number): [x: number, y: number] {
    return this.turned ? [y, this.height - x] : [x, y];
  }

  box(el: Element): Box {
    const r = el.getBoundingClientRect();
    if (!this.turned) return { left: r.left, top: r.top, width: r.width, height: r.height };
    return { left: r.top, top: this.height - r.right, width: r.height, height: r.width };
  }
}

export const display = new Display();

/** Browsers on iPhones do not let a page do this. */
export const canTakeScreen = (): boolean => document.fullscreenEnabled === true;

/** On an iPhone the bars of the browser only go away when the game is opened from the home screen. */
export const barsStay = (): boolean => !canTakeScreen() && (navigator as Navigator & { standalone?: boolean }).standalone === false;

type Turning = Partial<Pick<ScreenOrientation, 'unlock'>> & { lock?: (o: 'landscape') => Promise<void> };

/** Fills the whole screen and keeps a phone wide, where that is allowed. The first time works only right after a touch. */
export async function takeScreen(): Promise<void> {
  if (!canTakeScreen()) return;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as Turning | undefined)?.lock?.('landscape');
  } catch {
    // Not here or not now: the game plays in the window, and `Display` keeps it wide.
  }
}

/** Lets a phone turn again, for the keyboard. `takeScreen` ends it. */
export function freeScreen(): void {
  try {
    (screen.orientation as Turning | undefined)?.unlock?.();
  } catch {
    // A frame that may not do this never held it.
  }
}
