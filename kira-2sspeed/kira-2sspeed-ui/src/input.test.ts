// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Keys, type Command } from './input';

let keys: Keys;
let detach: () => void;
let commands: Command[];

beforeEach(() => {
  keys = new Keys();
  commands = [];
  keys.onCommand = (c) => void commands.push(c);
  detach = keys.attach(window);
});

afterEach(() => {
  detach();
  document.body.replaceChildren();
});

const down = (code: string, init: KeyboardEventInit = {}, target: EventTarget = window): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { code, key: init.key ?? code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
};
const up = (code: string): void => void window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }));

describe('the steering wheel', () => {
  it('turns only in a race and springs back when the race stops', () => {
    keys.steer(0.6);
    expect(keys.input.turn).toBe(0);
    keys.mode = 'race';
    keys.steer(0.6);
    expect(keys.input.turn).toBe(0.6);
    keys.mode = 'menu';
    expect(keys.input.turn).toBe(0);
  });

  it('is let go when the window loses the keyboard', () => {
    keys.mode = 'race';
    keys.steer(-1);
    window.dispatchEvent(new Event('blur'));
    expect(keys.input.turn).toBe(0);
  });
});

describe('driving keys', () => {
  beforeEach(() => {
    keys.mode = 'race';
  });

  it('drives with the arrows, Shift, Ctrl or Space, and R', () => {
    for (const [code, field] of [
      ['ArrowUp', 'gas'], ['ArrowDown', 'brake'], ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ShiftLeft', 'drift'],
      ['ShiftRight', 'drift'], ['ControlLeft', 'nitro'], ['ControlRight', 'nitro'], ['Space', 'nitro'], ['KeyR', 'reset'],
    ] as const) {
      expect(down(code).defaultPrevented, code).toBe(true);
      expect(keys.input[field], code).toBe(true);
      up(code);
      expect(keys.input[field], code).toBe(false);
    }
  });

  it('resets the car with R while Ctrl burns N2O, instead of reloading the page', () => {
    down('ControlLeft');
    const e = down('KeyR', { ctrlKey: true });
    expect(e.defaultPrevented).toBe(true);
    expect(keys.input).toMatchObject({ nitro: true, reset: true });
    expect(down('KeyR', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true);
  });

  it('goes on with what is still held when one street leads to the next', () => {
    down('ArrowUp');
    down('ArrowLeft');
    keys.mode = 'menu';
    up('ArrowLeft');
    keys.mode = 'race';
    expect(keys.input.gas).toBe(false);
    keys.resume();
    expect(keys.input).toMatchObject({ gas: true, left: false });
    window.dispatchEvent(new Event('blur'));
    keys.resume();
    expect(keys.input.gas).toBe(false);
  });

  it('sounds the horn with H, changes the view with C and looks back with B', () => {
    down('KeyH');
    expect(keys.input.horn).toBe(true);
    down('KeyB');
    expect(keys.behind).toBe(true);
    up('KeyH');
    up('KeyB');
    expect([keys.input.horn, keys.behind]).toEqual([false, false]);
    expect(down('KeyC').defaultPrevented).toBe(true);
    down('KeyC', { repeat: true });
    expect(commands).toEqual(['view']);
    down('KeyB');
    keys.mode = 'menu';
    expect(keys.behind).toBe(false);
    down('KeyC');
    expect(commands).toEqual(['view']);
  });

  it('fires the small boost with W, and leaves the throttle to the arrow', () => {
    down('ArrowUp');
    expect(keys.input).toMatchObject({ gas: true, mini: false });
    down('KeyW');
    expect(keys.input).toMatchObject({ gas: true, mini: true });
  });

  it('asks before Ctrl + W closes the tab during a race, and only then', () => {
    const leave = (): boolean => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(leave()).toBe(false);
    down('ControlLeft');
    expect(leave()).toBe(true);
    keys.mode = 'menu';
    expect(leave()).toBe(false);
  });

  it('leaves A S D and other browser shortcuts alone', () => {
    for (const code of ['KeyA', 'KeyS', 'KeyD', 'KeyT', 'Tab', 'F12']) expect(down(code, { ctrlKey: true }).defaultPrevented, code).toBe(false);
    expect(Object.values(keys.input).some(Boolean)).toBe(false);
  });

  it('follows the arrow pressed last and falls back to the one still held', () => {
    down('ArrowLeft');
    down('ArrowRight');
    expect(keys.input).toMatchObject({ left: false, right: true });
    up('ArrowRight');
    expect(keys.input).toMatchObject({ left: true, right: false });
    down('ArrowRight');
    down('ArrowLeft', { repeat: true }); // auto-repeat of the older key is not a new press
    expect(keys.input).toMatchObject({ left: false, right: true });
  });

  it('keeps a control on while one of its two keys is still held', () => {
    down('ShiftLeft');
    down('ShiftRight');
    up('ShiftLeft');
    expect(keys.input.drift).toBe(true);
    up('ShiftRight');
    expect(keys.input.drift).toBe(false);
  });

  it('lets go of everything when the window loses focus, the tab is hidden or the mode changes', () => {
    const hold = (): void => {
      for (const code of ['ArrowUp', 'ArrowLeft', 'ShiftLeft', 'ControlLeft']) down(code);
      expect(keys.input).toMatchObject({ gas: true, left: true, drift: true, nitro: true });
    };
    const free = (): void => expect(Object.values(keys.input).some(Boolean)).toBe(false);
    hold();
    window.dispatchEvent(new Event('blur'));
    free();
    hold();
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    free();
    hold();
    keys.mode = 'menu';
    free();
    // Still physically held: the release that follows must not confuse anything.
    keys.mode = 'race';
    up('ArrowUp');
    free();
  });

  it('takes touch buttons through the same door', () => {
    keys.press('ArrowLeft');
    keys.press('ShiftLeft');
    expect(keys.input).toMatchObject({ left: true, drift: true });
    keys.release('ArrowLeft');
    expect(keys.input.left).toBe(false);
  });

  it('pauses with Escape, once per press', () => {
    down('Escape');
    down('Escape', { repeat: true });
    expect(commands).toEqual(['pause']);
  });
});

describe('F5', () => {
  it('means ready in a room, and only there', () => {
    keys.mode = 'room';
    expect(down('F5').defaultPrevented).toBe(true);
    down('F5', { repeat: true });
    expect(commands).toEqual(['ready']);
    keys.mode = 'menu';
    expect(down('F5').defaultPrevented).toBe(false);
    keys.mode = 'race';
    expect(down('F5').defaultPrevented).toBe(false);
    expect(commands).toEqual(['ready']);
  });

  it('does not throw a player out of an online race', () => {
    keys.mode = 'race';
    keys.online = true;
    expect(down('F5').defaultPrevented).toBe(true);
    expect(commands).toEqual([]);
  });

  it('still reloads with Ctrl', () => {
    keys.mode = 'room';
    expect(down('F5', { ctrlKey: true }).defaultPrevented).toBe(false);
  });
});

describe('V', () => {
  it('is the microphone in a room and in a race with others, not elsewhere', () => {
    down('KeyV');
    keys.mode = 'race';
    keys.online = false;
    down('KeyV');
    expect(commands).toEqual([]);
    keys.online = true;
    down('KeyV');
    down('KeyV', { repeat: true });
    keys.mode = 'room';
    down('KeyV');
    down('KeyV', { ctrlKey: true });
    expect(commands).toEqual(['mic', 'mic']);
  });
});

describe('number keys', () => {
  it('show a face in a race and in a room, not in the menu or while typing', () => {
    const said: number[] = [];
    keys.onEmote = (n) => void said.push(n);
    down('Digit1');
    keys.mode = 'room';
    down('Digit1');
    keys.mode = 'race';
    down('Numpad8');
    down('Digit8', { repeat: true });
    down('Digit2', { ctrlKey: true });
    down('Digit9');
    const field = document.body.appendChild(document.createElement('input'));
    down('Digit3', {}, field);
    expect(said).toEqual([0, 7]);
  });
});

describe('Backspace', () => {
  it('goes back in menus and rooms', () => {
    keys.mode = 'menu';
    expect(down('Backspace').defaultPrevented).toBe(true);
    keys.mode = 'room';
    down('Backspace');
    expect(commands).toEqual(['back', 'back']);
  });

  it('deletes text in a field', () => {
    keys.mode = 'menu';
    const input = document.createElement('input');
    document.body.append(input);
    expect(down('Backspace', {}, input).defaultPrevented).toBe(false);
    expect(commands).toEqual([]);
  });
});

describe('a question on the road', () => {
  it('is answered with Enter and Backspace, once per press', () => {
    keys.mode = 'race';
    expect(down('Enter').defaultPrevented).toBe(true);
    down('Enter', { repeat: true });
    down('Backspace');
    expect(commands).toEqual(['yes', 'no']);
  });

  it('leaves Enter to the buttons of a page', () => {
    keys.mode = 'menu';
    expect(down('Enter').defaultPrevented).toBe(false);
    expect(commands).toEqual([]);
  });
});

describe('menu keys', () => {
  it('leaves arrows and space to the page', () => {
    keys.mode = 'menu';
    for (const code of ['ArrowUp', 'ArrowLeft', 'Space', 'KeyR', 'ShiftLeft']) expect(down(code).defaultPrevented, code).toBe(false);
    expect(Object.values(keys.input).some(Boolean)).toBe(false);
  });
});

describe('on foot', () => {
  beforeEach(() => {
    keys.mode = 'walk';
  });

  it('goes where arrows and WASD point', () => {
    down('KeyW');
    down('ArrowRight');
    expect(keys.walk).toMatchObject({ on: 1, right: 1, run: false, leap: false });
    down('KeyS');
    expect(keys.walk.on).toBe(-1);
    up('KeyS');
    up('ArrowRight');
    expect(keys.walk).toMatchObject({ on: 1, right: 0 });
    down('ShiftLeft');
    down('Space');
    expect(keys.walk).toMatchObject({ run: true, leap: true });
    keys.mode = 'menu';
    expect(keys.walk).toMatchObject({ on: 0, right: 0, run: false, leap: false });
  });

  it('runs when the stick is pushed all the way', () => {
    keys.stick(0.3, 0.5);
    expect(keys.walk).toMatchObject({ right: 0.3, on: 0.5, run: false });
    keys.stick(0, 1);
    expect(keys.walk.run).toBe(true);
    keys.stick(0, 0);
    expect(keys.walk).toMatchObject({ right: 0, on: 0, run: false });
  });

  it('talks, waves, dances and goes to places', () => {
    for (const code of ['KeyE', 'Enter', 'KeyF', 'KeyG', 'KeyM', 'Escape']) down(code);
    expect(commands).toEqual(['talk', 'talk', 'wave', 'dance', 'places', 'pause']);
  });

  it('leaves the browser its own keys, and no car moves', () => {
    expect(down('KeyR', { ctrlKey: true }).defaultPrevented).toBe(false);
    down('KeyW', { ctrlKey: true });
    expect(keys.walk.on).toBe(0);
    down('ArrowUp');
    expect(keys.input.gas).toBe(false);
  });
});
