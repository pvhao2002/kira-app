// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Keys } from '../input';
import { touchControls, walkControls, wheelTurn } from './touch';

/** The left side of a phone, 200 pixels wide, and a way to put fingers on it. */
function glass(keys: Keys, wheel: boolean): { page: HTMLElement; finger: (type: string, pointerId: number, clientX?: number, isPrimary?: boolean) => void } {
  keys.mode = 'race';
  const page = touchControls(keys, wheel, false, () => {});
  const pad = page.querySelector<HTMLElement>('.steer')!;
  pad.setPointerCapture = () => {};
  pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => '' });
  return {
    page,
    finger(type, pointerId, clientX = 0, isPrimary = false) {
      const e = new MouseEvent(type, { clientX, cancelable: true });
      Object.assign(e, { pointerId, isPrimary });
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

  it('takes a finger for each, as on a tablet that lies on a table: the last one counts', () => {
    const keys = new Keys();
    const { finger } = glass(keys, false);
    const way = (): boolean[] => [keys.input.left, keys.input.right];
    finger('pointerdown', 1, 40);
    finger('pointerdown', 2, 160);
    expect(way()).toEqual([false, true]);
    // The first one lifts only now, as when two fingers take turns.
    finger('pointerup', 1);
    expect(way()).toEqual([false, true]);
    finger('pointerdown', 3, 40);
    expect(way()).toEqual([true, false]);
    finger('pointerup', 3);
    expect(way()).toEqual([false, true]);
    finger('pointerup', 2);
    expect(way()).toEqual([false, false]);
  });

  it('has the same other buttons as the wheel', () => {
    const names = (wheel: boolean): (string | null)[] => [...touchControls(new Keys(), wheel, false, () => {}).querySelectorAll('button:not(.arrow)')].map((b) => b.getAttribute('aria-label'));
    expect(names(false)).toEqual(['Drift', 'Xả N2O', 'Phanh', 'Bấm còi', 'Đưa xe về đường', 'Đổi góc nhìn']);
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

describe('a finger whose lifting nobody told', () => {
  // A warning of the system or a gesture with five fingers takes the glass away, and some browsers say nothing.
  it.each([['buttons', false], ['wheel', true]] as const)('does not hold the %s for ever', (_, wheel) => {
    const keys = new Keys();
    const { finger } = glass(keys, wheel);
    finger('pointerdown', 1, 20, true);
    finger('pointerdown', 7, 180, true); // the first finger on the glass again, so the other is gone
    expect(wheel ? keys.input.turn < 0 : keys.input.right && !keys.input.left).toBe(true);
    finger('pointerup', 7);
    expect([keys.input.left, keys.input.right, Math.abs(keys.input.turn)]).toEqual([false, false, 0]);
  });

  it('does not hold the stick of a walk either', () => {
    const keys = new Keys();
    keys.mode = 'walk';
    const pad = walkControls(keys).querySelector<HTMLElement>('.stick')!;
    pad.setPointerCapture = () => {};
    const finger = (type: string, pointerId: number, clientX: number): void =>
      void pad.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, cancelable: true }), { pointerId, isPrimary: true }));
    finger('pointerdown', 1, 50);
    finger('pointermove', 1, 100);
    finger('pointerdown', 2, 50);
    finger('pointermove', 2, 0);
    expect(keys.walk.right).toBeLessThan(0);
  });

  it('is forgotten with the keys when the window loses the eye', () => {
    const keys = new Keys();
    const { finger } = glass(keys, false);
    finger('pointerdown', 1, 40, true);
    keys.releaseAll();
    finger('pointerdown', 2, 40, true);
    expect(keys.input.left).toBe(true);
  });
});

describe('the edge of a tablet', () => {
  const taken = (el: Element): boolean => !el.dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }));

  it('takes every touch at once, before the browser waits for a swipe to the page before', () => {
    const face = document.createElement('button');
    for (const controls of [touchControls(new Keys(), false, false, () => {}, face), touchControls(new Keys(), true, true, () => {}, face), walkControls(new Keys(), face)]) {
      for (const el of controls.querySelectorAll('.steer, .arrow, .actions .thumb, .reset, .stick, .hop')) expect(taken(el), el.className).toBe(true);
      expect(taken(face), 'a click still comes of it').toBe(false);
    }
  });
});
