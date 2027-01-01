// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { barsStay, canTakeScreen, Display, freeScreen, takeScreen } from './screen';

const resize = (w: number, h: number): void => void Object.assign(window, { innerWidth: w, innerHeight: h });
const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => '' });

describe('the screen of the game', () => {
  let display: Display;
  let page: HTMLElement;
  beforeEach(() => {
    page = document.createElement('div');
    display = new Display();
  });

  it('is the window as it is on a computer, also on a tall one', () => {
    resize(900, 1400);
    display.mount(page, false);
    expect([display.width, display.height, display.turned]).toEqual([900, 1400, false]);
    expect(display.at(30, 40)).toEqual([30, 40]);
    expect(page.style.transform).toBe('');
  });

  it('lies on its side while a phone is held upright', () => {
    resize(390, 844);
    display.mount(page, true);
    expect([display.width, display.height, display.turned]).toEqual([844, 390, true]);
    expect(page.style.transform).toBe('translateX(390px) rotate(90deg)');
    // The game starts at the top right corner of the phone and runs down its right edge.
    expect(display.at(390, 0)).toEqual([0, 0]);
    expect(display.at(390, 844)).toEqual([844, 0]);
    expect(display.at(0, 0)).toEqual([0, 390]);
  });

  it('knows where things are in the game when the page is turned', () => {
    resize(390, 844);
    display.mount(page, true);
    const button = document.createElement('button');
    button.getBoundingClientRect = () => rect(300, 700, 60, 100);
    expect(display.box(button)).toEqual({ left: 700, top: 30, width: 100, height: 60 });
  });

  it('is straight again as soon as the phone is', () => {
    resize(390, 844);
    display.mount(page, true);
    resize(844, 390);
    display.fit();
    expect([display.width, display.height, display.turned]).toEqual([844, 390, false]);
    expect(page.style.transform).toBe('');
  });

  it('stays upright on pages for typing', () => {
    resize(390, 844);
    display.mount(page, true);
    display.upright = true;
    display.fit();
    expect([display.width, display.height, display.turned]).toEqual([390, 844, false]);
  });

  it('stays upright while a text field has the keyboard, but not for a slider', () => {
    resize(390, 844);
    document.body.replaceChildren(page);
    page.innerHTML = '<input type="text" id="code"><input type="range" id="sound">';
    display.mount(page, true);
    page.querySelector<HTMLElement>('#code')!.focus();
    display.fit();
    expect(display.turned).toBe(false);
    page.querySelector<HTMLElement>('#sound')!.focus();
    display.fit();
    expect(display.turned).toBe(true);
  });
});

describe('a keyboard over the page', () => {
  let display: Display;
  let page: HTMLElement;
  const seen = (height: number, offsetTop = 0, scale = 1): void => void Object.defineProperty(window, 'visualViewport', { configurable: true, value: { height, offsetTop, scale } });
  const from = (): string => document.documentElement.style.getPropertyValue('--from');
  beforeEach(() => {
    page = document.createElement('div');
    page.innerHTML = '<input type="text" id="code"><button></button>';
    document.body.replaceChildren(page);
    display = new Display();
    resize(1180, 820);
    seen(820);
    display.mount(page, true);
    page.querySelector('input')!.focus();
  });
  afterEach(() => Reflect.deleteProperty(window, 'visualViewport'));

  it('leaves the game what is above it on a wide screen', () => {
    seen(420);
    display.fit();
    expect([display.width, display.height]).toEqual([1180, 420]);
    expect(page.style.height).toBe('420px');
  });

  it('is followed when the browser moves the page for it', () => {
    seen(420, 130);
    display.fit();
    expect([page.style.top, from()]).toEqual(['130px', '130px']);
    expect(display.at(30, 140)).toEqual([30, 10]);
    page.getBoundingClientRect = () => rect(0, 130, 1180, 420);
    expect(display.box(page)).toEqual({ left: 0, top: 0, width: 1180, height: 420 });
  });

  it('gives all of it back when the typing ends', () => {
    seen(420, 130);
    display.fit();
    page.querySelector('input')!.blur();
    display.fit();
    expect([display.height, page.style.top, from()]).toEqual([820, '0px', '0px']);
  });

  it('is not what makes the page smaller when somebody zooms', () => {
    seen(410, 200, 2);
    display.fit();
    expect([display.height, page.style.top]).toEqual([820, '0px']);
  });

  it('is left to the browser while a phone is held upright: the page is long enough there', () => {
    resize(390, 844);
    seen(500);
    display.fit();
    expect(display.height).toBe(844);
  });
});

describe('taking the whole screen', () => {
  const lock = vi.fn(async () => {});
  const unlock = vi.fn(() => {});
  const ask = vi.fn(async () => {});
  beforeEach(() => {
    lock.mockClear();
    unlock.mockClear();
    ask.mockClear();
    Object.assign(document.documentElement, { requestFullscreen: ask });
    Object.defineProperty(window, 'screen', { configurable: true, value: { orientation: { lock, unlock } } });
  });
  afterEach(() => {
    Reflect.deleteProperty(document, 'fullscreenEnabled');
    Reflect.deleteProperty(document, 'fullscreenElement');
    Reflect.deleteProperty(navigator, 'standalone');
  });
  const browser = (enabled: boolean | undefined, now: Element | null = null): void => {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: enabled });
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: now });
  };

  it('also keeps the phone wide', async () => {
    browser(true);
    await takeScreen();
    expect(ask).toHaveBeenCalledOnce();
    expect(lock).toHaveBeenCalledWith('landscape');
  });

  it('does not ask a browser that cannot', async () => {
    browser(undefined);
    await takeScreen();
    expect(ask).not.toHaveBeenCalled();
    expect(lock).not.toHaveBeenCalled();
  });

  it('does not ask twice, but turns a phone back that was free to turn for typing', async () => {
    browser(true, document.body);
    freeScreen();
    expect(unlock).toHaveBeenCalledOnce();
    await takeScreen();
    expect(ask).not.toHaveBeenCalled();
    expect(lock).toHaveBeenCalledWith('landscape');
  });

  it('frees nothing where phones cannot be held at all, or a frame may not', () => {
    unlock.mockImplementationOnce(() => {
      throw new Error('SecurityError');
    });
    expect(() => freeScreen()).not.toThrow();
    Object.defineProperty(window, 'screen', { configurable: true, value: {} });
    expect(() => freeScreen()).not.toThrow();
  });

  it('knows the iPhone, whose browser keeps its bars until the game is on the home screen', () => {
    const phone = (standalone: boolean | undefined, enabled?: boolean): boolean => {
      browser(enabled);
      if (standalone === undefined) Reflect.deleteProperty(navigator, 'standalone');
      else Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
      return barsStay();
    };
    expect(phone(false)).toBe(true);
    expect(phone(true)).toBe(false);
    expect(phone(undefined, true)).toBe(false);
  });

  it('leaves an iPad alone: in full screen it takes quick thumbs for typing and covers the game with a warning', async () => {
    browser(true);
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: false });
    expect([canTakeScreen(), barsStay()]).toEqual([false, true]);
    await takeScreen();
    expect(ask).not.toHaveBeenCalled();
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    expect([canTakeScreen(), barsStay()]).toEqual([false, false]);
  });

  it('lives with a no', async () => {
    browser(true);
    ask.mockRejectedValueOnce(new TypeError('not now'));
    await expect(takeScreen()).resolves.toBeUndefined();
    lock.mockRejectedValueOnce(new Error('NotSupportedError'));
    await expect(takeScreen()).resolves.toBeUndefined();
  });
});
