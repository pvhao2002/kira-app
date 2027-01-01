// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { holdZoom } from './zoom';

const read = (name: string): string => readFileSync(`${process.cwd()}/${name}`, 'utf8');

describe('the page keeps its size', () => {
  let now = 0;
  let off = (): void => {};
  beforeEach(() => {
    now = 1000;
    document.body.innerHTML = `
      <p>Chờ chút</p><p id="far">Xa</p>
      <button id="next"><i>Kế</i></button><input type="text"><label>Tên</label>
      <div class="actions"><button id="drift">Drift</button></div>`;
    off = holdZoom(document);
  });
  afterEach(() => off());

  /** A tap after `wait` ms; whether the browser may make something of it. */
  const tap = (what: string, wait: number, [x, y] = [50, 50]): boolean => {
    now += wait;
    const e = new Event('touchend', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'timeStamp', { value: now });
    Object.assign(e, { changedTouches: [{ clientX: x, clientY: y }], touches: [] });
    return document.querySelector(what)!.dispatchEvent(e);
  };

  it('takes the second of two quick taps from the browser', () => {
    expect(tap('p', 0)).toBe(true);
    expect(tap('p', 200)).toBe(false);
    expect(tap('p', 200)).toBe(false);
    expect(tap('p', 900)).toBe(true);
  });

  it('leaves two fingers in different places alone', () => {
    expect(tap('p', 0, [10, 10])).toBe(true);
    expect(tap('#far', 100, [300, 400])).toBe(true);
  });

  it('never swallows the click of a button or the cursor of a field', () => {
    for (const what of ['#next i', 'input', 'label']) {
      tap(what, 1000);
      expect(tap(what, 150), what).toBe(true);
    }
  });

  it('takes it from the thumb buttons, which do not wait for a click', () => {
    tap('#drift', 1000);
    expect(tap('#drift', 150)).toBe(false);
  });

  it('stops two fingers that pull', () => {
    for (const type of ['gesturestart', 'gesturechange']) expect(document.querySelector('p')!.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })), type).toBe(false);
  });

  it('says so to browsers that listen to the page or its styles', () => {
    expect(read('index.html')).toMatch(/name="viewport" content="[^"]*maximum-scale=1, user-scalable=no/);
    // On every element: in Safari whatever can be scrolled starts anew and would allow it again.
    expect(read('src/styles.css')).toMatch(/:where\(:not\(\[type='range'\]\)\) \{\s*touch-action: pan-x pan-y;/);
    expect(read('src/styles.css')).not.toContain('touch-action: manipulation');
  });
});
