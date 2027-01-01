import { display } from '../screen';
import { clamp } from '../sim/math';
import { h, icon } from './dom';
import { atOnce } from './touch';

/** How far the player has moved what the left thumb steers with: 0 is the corner, 1 as far to the middle or up as there is room. */
export interface Hands {
  x: number;
  y: number;
}

/** Pixels to the middle and up. On a phone the speed and the portrait are close. */
const room = (): [number, number] => (display.height > 520 ? [display.width * 0.14, display.height * 0.3] : [display.width * 0.07, display.height * 0.15]);

/** Tells the styles. Call it when the screen has changed, too. */
export function seat(hands: Hands): void {
  const [x, y] = room();
  const { style } = document.getElementById('screen')!;
  style.setProperty('--in', `${Math.round(hands.x * x)}px`);
  style.setProperty('--up', `${Math.round(hands.y * y)}px`);
}

/**
 * The player drags it to where the thumb lies. The finger may start anywhere: on some tablets the corner itself is deaf, which
 * is what this is for.
 */
export function openHands(hands: Hands, wheel: boolean, saved: () => void): void {
  const glass = atOnce(h('div', { class: 'glass' }));
  const dialog = h('dialog', { class: 'dialog hands', 'aria-label': 'Vị trí nút lái' },
    h('div', { class: wheel ? 'touch' : 'touch arrows', 'aria-hidden': 'true' },
      h('div', { class: 'steer' }, (['left', 'right'] as const).map((way) => (wheel ? icon(way) : h('span', { class: 'thumb arrow' }, icon(way))))),
      h('div', { class: 'actions' },
        h('span', { class: 'thumb round drift' }, 'Drift'), h('span', { class: 'thumb round nitro' }, icon('bottle')), h('span', { class: 'thumb round brake' }, 'Phanh')),
      h('p', { class: 'pace' }, '0 km/h')),
    glass,
    h('div', { class: 'hint' },
      h('h2', {}, 'Vị trí nút lái'),
      h('p', {}, `Đặt ngón tay ở bất kỳ đâu rồi kéo, ${wheel ? 'vô lăng' : 'hai nút ← →'} sẽ đi theo.`),
      h('div', { class: 'row' },
        h('button', {
          type: 'button', class: 'btn',
          onclick: () => {
            hands.x = hands.y = 0;
            seat(hands);
            saved();
          },
        }, 'Về như cũ'),
        h('button', { type: 'button', class: 'btn go', autofocus: true, onclick: () => dialog.close() }, 'Xong'))));
  let held: { id: number; at: [number, number]; from: Hands } | null = null;
  glass.addEventListener('pointerdown', (e) => {
    if (held) return;
    held = { id: e.pointerId, at: display.at(e.clientX, e.clientY), from: { ...hands } };
    glass.setPointerCapture(e.pointerId);
  });
  glass.addEventListener('pointermove', (e) => {
    if (e.pointerId !== held?.id) return;
    const [x, y] = display.at(e.clientX, e.clientY);
    const [wide, high] = room();
    hands.x = clamp(held.from.x + (x - held.at[0]) / wide, 0, 1);
    hands.y = clamp(held.from.y - (y - held.at[1]) / high, 0, 1);
    seat(hands);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    glass.addEventListener(type, (e) => {
      if (e.pointerId !== held?.id) return;
      held = null;
      saved();
    });
  }
  dialog.addEventListener('close', () => dialog.remove());
  document.getElementById('screen')!.append(dialog);
  dialog.showModal();
}
