// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { roam } from './roam';

/** A page of buttons at the places given: [left, top, width, height]. */
function page(html: string, places: Record<string, [number, number, number, number]>): HTMLElement {
  document.body.innerHTML = `<main>${html}</main>`;
  for (const el of document.querySelectorAll<HTMLElement>('button, input, select')) {
    const [x, y, w, h] = places[el.id] ?? [0, 0, 0, 0];
    el.getBoundingClientRect = () => new DOMRect(x, y, w, h);
  }
  return document.querySelector('main')!;
}

const press = (root: HTMLElement, key: string, first?: HTMLElement): string | undefined => {
  const e = new KeyboardEvent('keydown', { key, cancelable: true });
  const to = roam(root, e, first);
  expect(e.defaultPrevented).toBe(to !== null);
  return to === null ? undefined : document.activeElement!.id;
};
const at = (id: string): void => document.getElementById(id)!.focus();

describe('the arrows on a page', () => {
  let root: HTMLElement;
  beforeEach(() => {
    root = page('<button id="gear"></button><button id="go"></button><button id="a"></button><button id="b"></button><button id="c"></button><button id="off" disabled></button><button id="gone"></button><button id="next" class="turn"></button>', {
      gear: [900, 10, 50, 50], go: [400, 300, 200, 60], a: [100, 500, 200, 80], b: [400, 500, 200, 80], c: [700, 500, 200, 80], off: [400, 400, 200, 60], next: [610, 310, 40, 40],
    });
  });

  it('go to the nearest button that way, past those that are off, hidden or only turn a row', () => {
    at('go');
    expect(press(root, 'ArrowDown')).toBe('b');
    expect(press(root, 'ArrowRight')).toBe('c');
    expect(press(root, 'ArrowLeft')).toBe('b');
    expect(press(root, 'ArrowLeft')).toBe('a');
    expect(press(root, 'ArrowUp')).toBe('go');
    expect(press(root, 'ArrowUp')).toBe('gear');
  });

  it('stay where nothing lies further that way, and leave other keys alone', () => {
    at('a');
    expect(press(root, 'ArrowLeft')).toBeUndefined();
    expect(document.activeElement!.id).toBe('a');
    expect(press(root, 'Enter')).toBeUndefined();
  });

  it('begin at the main button when nothing has the keyboard', () => {
    expect(press(root, 'ArrowDown', document.getElementById('go')!)).toBe('go');
    (document.activeElement as HTMLElement).blur();
    expect(press(root, 'ArrowDown')).toBe('gear');
  });

  it('enter a row of options at the one that is on, and walk freely inside it', () => {
    root = page('<div role="radiogroup"><button id="x" aria-checked="false"></button><button id="y" aria-checked="false"></button><button id="z" aria-checked="true"></button></div><button id="go"></button>', {
      x: [100, 100, 80, 40], y: [200, 100, 80, 40], z: [300, 100, 80, 40], go: [100, 300, 80, 40],
    });
    at('go');
    expect(press(root, 'ArrowUp')).toBe('z');
    expect(press(root, 'ArrowLeft')).toBe('y');
  });

  it('leave a slider and a list to themselves sideways, and a field for text too', () => {
    root = page('<input id="s" type="range"><select id="l"></select><input id="t" type="text"><button id="go"></button>', {
      s: [100, 0, 200, 40], l: [100, 100, 200, 40], t: [100, 200, 200, 40], go: [400, 0, 80, 300],
    });
    for (const id of ['s', 'l', 't']) {
      at(id);
      expect(press(root, 'ArrowRight')).toBeUndefined();
    }
    at('s');
    expect(press(root, 'ArrowDown')).toBe('l');
    expect(press(root, 'ArrowDown')).toBe('t');
  });
});
