// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { display } from '../screen';
import { openHands, seat, type Hands } from './hands';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = () => {}; // jsdom has neither
  HTMLDialogElement.prototype.close = function close() {
    this.dispatchEvent(new Event('close'));
  };
});

describe('the place of the steering buttons', () => {
  let hands: Hands;
  const saved = vi.fn();
  const screen = (): HTMLElement => document.getElementById('screen')!;
  const finger = (type: string, clientX: number, clientY: number, pointerId = 1): void =>
    void document.querySelector('dialog .glass')!.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, clientY, cancelable: true }), { pointerId }));
  const button = (text: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((b) => b.textContent === text)!;
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"></div>';
    hands = { x: 0, y: 0 };
    saved.mockClear();
    display.width = 1000;
    display.height = 800;
    Element.prototype.setPointerCapture = () => {};
    openHands(hands, false, saved);
  });

  it('follows a finger from anywhere on the glass', () => {
    finger('pointerdown', 600, 300);
    finger('pointermove', 670, 180);
    expect(hands.x).toBeCloseTo(0.5);
    expect(hands.y).toBeCloseTo(0.5);
    expect(screen().style.getPropertyValue('--in')).toBe('70px');
    expect(screen().style.getPropertyValue('--up')).toBe('120px');
    expect(saved).not.toHaveBeenCalled();
    finger('pointerup', 670, 180);
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('stays where there is room, and hears one finger only', () => {
    finger('pointerdown', 100, 700);
    finger('pointermove', 0, 790);
    expect(hands).toEqual({ x: 0, y: 0 });
    finger('pointerdown', 500, 500, 2);
    finger('pointermove', 900, 100, 2);
    expect(hands).toEqual({ x: 0, y: 0 });
    finger('pointermove', 900, 0);
    expect(hands).toEqual({ x: 1, y: 1 });
  });

  it('goes back to where it was made', () => {
    hands.x = hands.y = 0.7;
    button('Về như cũ').click();
    expect(hands).toEqual({ x: 0, y: 0 });
    expect(screen().style.getPropertyValue('--in')).toBe('0px');
    expect(saved).toHaveBeenCalledTimes(1);
    button('Xong').click();
    expect(document.querySelector('dialog')).toBeNull();
  });

  it('moves less on a phone, where the speed is close', () => {
    display.width = 800;
    display.height = 400;
    seat({ x: 1, y: 1 });
    expect(screen().style.getPropertyValue('--in')).toBe('56px');
    expect(screen().style.getPropertyValue('--up')).toBe('60px');
  });
});
