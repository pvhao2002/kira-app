import type { Keys } from '../input';
import { clamp } from '../sim/math';
import { h, icon } from './dom';

/** How far the wheel is turned by a thumb `x` pixels right of its middle: 1 is all the way to the left, as for the car. */
export function wheelTurn(x: number, radius: number): number {
  const far = clamp(Math.abs(x) / (radius * 0.8), 0, 1);
  const dead = 0.08;
  return far <= dead ? 0 : -Math.sign(x) * ((far - dead) / (1 - dead)) ** 1.25;
}

/** Thumb controls. The buttons press the same keys as the keyboard. The throttle is automatic after the start. */
export function touchControls(keys: Keys): HTMLElement {
  const button = (code: string, cls: string, label: string, content: Node | string): HTMLElement => {
    const el = h('button', { type: 'button', class: `thumb ${cls}`, 'aria-label': label, tabindex: -1 }, content);
    const off = (): void => {
      keys.release(code);
      el.classList.remove('down');
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      keys.press(code);
      el.classList.add('down');
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(type, off);
    return el;
  };

  // The wheel itself is drawn by the HUD; this is the glass over it that the thumb touches.
  const pad = h('div', { class: 'steer', 'aria-label': 'Lái trái phải' }, icon('left'), icon('right'));
  let finger: number | null = null;
  const follow = (e: PointerEvent): void => {
    const box = pad.getBoundingClientRect();
    keys.steer(wheelTurn(e.clientX - box.left - box.width / 2, box.width / 2));
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (finger !== null) return;
    finger = e.pointerId;
    pad.setPointerCapture(e.pointerId);
    pad.classList.add('down');
    follow(e);
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId === finger) follow(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    pad.addEventListener(type, (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      pad.classList.remove('down');
      keys.steer(0);
    });
  }

  return h('div', { class: 'touch' },
    pad,
    h('div', { class: 'actions' },
      button('ShiftLeft', 'round drift', 'Drift', 'Drift'),
      button('ControlLeft', 'round nitro', 'Xả N2O', icon('bottle')),
      button('ArrowDown', 'round brake', 'Phanh', 'Phanh'),
      button('ArrowUp', 'round go', 'Đạp ga', 'Ga'),
    ),
    button('KeyR', 'round reset', 'Đưa xe về đường', icon('reset')),
  );
}
