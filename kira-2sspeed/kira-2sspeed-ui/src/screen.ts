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
  /** So far down the glass the game begins: the browser has moved the page for the keyboard. */
  private from = 0;
  private el: HTMLElement | null = null;
  private phone = false;

  mount(el: HTMLElement, phone: boolean): void {
    this.el = el;
    this.phone = phone;
    this.fit();
  }

  /** Call when the window or the keyboard has changed. */
  fit(): void {
    const w = Math.max(1, window.innerWidth);
    let h = Math.max(1, window.innerHeight);
    const at = document.activeElement;
    const typing = at instanceof HTMLInputElement && at.type === 'text';
    this.free = this.upright || typing;
    // The keyboard of a tablet or an iPhone lies over the page and tells only this. On a wide screen it hides half of it.
    const seen = typing && w > h ? window.visualViewport : null;
    const left = seen ? Math.round(seen.height * seen.scale) : h;
    const over = left < h - 1;
    this.from = over ? Math.round(seen!.offsetTop) : 0;
    if (over) h = Math.max(1, left);
    this.turned = this.phone && h > w && !this.free;
    [this.width, this.height] = this.turned ? [h, w] : [w, h];
    document.documentElement.classList.toggle('turned', this.turned);
    // For dialogs, which lie over everything and not in the page.
    document.documentElement.style.setProperty('--from', `${this.from}px`);
    if (!this.el) return;
    const { style } = this.el;
    style.width = `${this.width}px`;
    style.height = `${this.height}px`;
    style.top = `${this.from}px`;
    style.transform = this.turned ? `translateX(${w}px) rotate(90deg)` : '';
  }

  /** From a place on the glass, as events tell it, to one in the game. */
  at(x: number, y: number): [x: number, y: number] {
    return this.turned ? [y, this.height - x] : [x, y - this.from];
  }

  box(el: Element): Box {
    const r = el.getBoundingClientRect();
    if (!this.turned) return { left: r.left, top: r.top - this.from, width: r.width, height: r.height };
    return { left: r.top, top: this.height - r.right, width: r.height, height: r.width };
  }
}

export const display = new Display();

/**
 * Browsers on iPhones do not let a page do this. An iPad does, but then takes quick thumbs for somebody who types into a false
 * keyboard: its warning covers the game and takes the fingers off the buttons, again and again. Only those two know `standalone`.
 */
export const canTakeScreen = (): boolean => document.fullscreenEnabled === true && !('standalone' in navigator);

/** On an iPhone or iPad the bars of the browser only go away when the game is opened from the home screen. */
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
