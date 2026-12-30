// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Keys } from '../input';
import { touchControls, wheelTurn } from './touch';

/** The left side of a phone, 200 pixels wide, and a way to put fingers on it. */
function glass(keys: Keys, wheel: boolean): { page: HTMLElement; finger: (type: string, pointerId: number, clientX?: number) => void } {
  keys.mode = 'race';
  const page = touchControls(keys, wheel, false);
  const pad = page.querySelector<HTMLElement>('.steer')!;
  pad.setPointerCapture = () => {};
  pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => '' });
  return {
    page,
    finger(type, pointerId, clientX = 0) {
      const e = new MouseEvent(type, { clientX, cancelable: true });
      Object.assign(e, { pointerId });
      pad.dispatchEvent(e);
    },
  };
}

describe('steering with two buttons', () => {
  it('presses the arrow keys, and a thumb can slide from one to the other', () => {
    const keys = new Keys();
    const { page, finger } = glass(keys, false);
    const lit = (): string[] => [...page.querySelectorAll('.arrow.down')].map((b) => b.getAttribute('aria-label')!);
    finger('pointerdown', 1, 40);
    expect([keys.input.left, keys.input.right, keys.input.turn]).toEqual([true, false, 0]);
    expect(lit()).toEqual(['Rẽ trái']);
    finger('pointermove', 1, 160);
    expect([keys.input.left, keys.input.right]).toEqual([false, true]);
    expect(lit()).toEqual(['Rẽ phải']);
    finger('pointerup', 1);
    expect([keys.input.left, keys.input.right]).toEqual([false, false]);
    expect(lit()).toEqual([]);
  });

  it('does not flutter while the thumb rests between them', () => {
    const keys = new Keys();
    const { finger } = glass(keys, false);
    finger('pointerdown', 1, 40);
    for (const x of [99, 101, 104]) finger('pointermove', 1, x);
    expect(keys.input.left).toBe(true);
    finger('pointermove', 1, 125);
    expect(keys.input.right).toBe(true);
    finger('pointermove', 1, 98);
    expect(keys.input.right).toBe(true);
  });

  it('has the same other buttons as the wheel', () => {
    const names = (wheel: boolean): (string | null)[] => [...touchControls(new Keys(), wheel, false).querySelectorAll('button:not(.arrow)')].map((b) => b.getAttribute('aria-label'));
    expect(names(false)).toEqual(['Drift', 'Xả N2O', 'Phanh', 'Đưa xe về đường']);
    expect(names(true)).toEqual(names(false));
  });
});

describe('steering with a thumb on the wheel', () => {
  it('turns towards the side the thumb is on, further out means more', () => {
    expect(wheelTurn(-30, 60)).toBeGreaterThan(0);
    expect(wheelTurn(30, 60)).toBeCloseTo(-wheelTurn(-30, 60), 10);
    expect(wheelTurn(-45, 60)).toBeGreaterThan(wheelTurn(-20, 60));
  });

  it('is straight in the middle and full before the rim', () => {
    expect(wheelTurn(2, 60)).toBe(0);
    expect(wheelTurn(-50, 60)).toBe(1);
    expect(wheelTurn(400, 60)).toBe(-1);
  });

  it('follows the finger that took the wheel and springs back when it lifts', () => {
    const keys = new Keys();
    const { finger } = glass(keys, true);
    finger('pointerdown', 1, 20);
    expect(keys.input.turn).toBe(1);
    // A second finger brushing the wheel changes nothing.
    finger('pointerdown', 2, 190);
    finger('pointermove', 2, 190);
    expect(keys.input.turn).toBe(1);
    finger('pointermove', 1, 190);
    expect(keys.input.turn).toBe(-1);
    finger('pointerup', 2);
    expect(keys.input.turn).toBe(-1);
    finger('pointerup', 1);
    expect(keys.input.turn).toBe(0);
  });
});
