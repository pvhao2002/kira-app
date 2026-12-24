// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Keys } from '../input';
import { touchControls, wheelTurn } from './touch';

describe('steering with a thumb', () => {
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
    keys.mode = 'race';
    const page = touchControls(keys);
    const pad = page.querySelector<HTMLElement>('.steer')!;
    pad.setPointerCapture = () => {};
    pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => '' });
    const finger = (type: string, pointerId: number, clientX = 0): void => {
      const e = new MouseEvent(type, { clientX, cancelable: true });
      Object.assign(e, { pointerId });
      pad.dispatchEvent(e);
    };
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
