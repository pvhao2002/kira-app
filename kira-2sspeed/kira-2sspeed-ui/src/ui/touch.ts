import type { Keys } from '../input';
import { h, icon } from './dom';

/** Thumb controls. They press the same keys as the keyboard. The throttle is automatic after the start. */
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

  // The two steering signs are one pad: the thumb slides from one to the other without lifting.
  const left = h('span', { class: 'thumb round' }, icon('left'));
  const right = h('span', { class: 'thumb round' }, icon('right'));
  const pad = h('div', { class: 'steer', 'aria-label': 'Lái trái phải' }, left, right);
  let side = 0;
  const steer = (next: number): void => {
    if (next === side) return;
    if (side) keys.release(side < 0 ? 'ArrowLeft' : 'ArrowRight');
    if (next) keys.press(next < 0 ? 'ArrowLeft' : 'ArrowRight');
    side = next;
    left.classList.toggle('down', side < 0);
    right.classList.toggle('down', side > 0);
  };
  const follow = (e: PointerEvent): void => {
    const box = pad.getBoundingClientRect();
    steer(e.clientX < box.left + box.width / 2 ? -1 : 1);
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    follow(e);
  });
  pad.addEventListener('pointermove', (e) => {
    if (pad.hasPointerCapture(e.pointerId)) follow(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) pad.addEventListener(type, () => steer(0));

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
