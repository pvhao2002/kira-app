import type { Keys } from '../input';
import { display } from '../screen';
import { clamp } from '../sim/math';
import { h, icon } from './dom';

/** How far the wheel is turned by a thumb `x` pixels right of its middle: 1 is all the way to the left, as for the car. */
export function wheelTurn(x: number, radius: number): number {
  const far = clamp(Math.abs(x) / (radius * 0.8), 0, 1);
  const dead = 0.08;
  return far <= dead ? 0 : -Math.sign(x) * ((far - dead) / (1 - dead)) ** 1.25;
}

/**
 * Takes every touch here at once. Close to the edge an iPad otherwise first waits whether a swipe to the page before comes of it,
 * and the thumb is heard late or not at all. `pointerdown` cannot refuse that, and no click comes of such a touch.
 */
export const atOnce = <E extends HTMLElement>(el: E): E => {
  el.addEventListener('touchstart', (e) => {
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  return el;
};

/**
 * Where the left thumb steers. The glass is larger than what it covers, so that it is found without a look. `move` hears how many
 * pixels right of its middle the thumb is, and half the width. `several`: of more fingers the last one counts, otherwise only the
 * first is heard.
 */
function glass(content: Node[], several: boolean, move: (x: number, half: number) => void, lift: () => void): HTMLElement {
  const pad = atOnce(h('div', { class: 'steer', 'aria-label': 'Lái trái phải' }, content));
  /** Where in the game each one is, oldest first. */
  const fingers = new Map<number, number>();
  const follow = (): void => {
    const { left, width } = display.box(pad);
    move([...fingers.values()].at(-1)! - left - width / 2, width / 2);
  };
  const across = (e: PointerEvent): number => display.at(e.clientX, e.clientY)[0];
  const clear = (): void => {
    fingers.clear();
    pad.classList.remove('held');
    lift();
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    // The first finger on the glass: whoever is still held here has lifted without a word, as when the system took the screen.
    if (e.isPrimary && fingers.size) clear();
    if (!several && fingers.size) return;
    fingers.set(e.pointerId, across(e));
    pad.classList.add('held');
    follow();
    pad.setPointerCapture(e.pointerId);
  });
  pad.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, across(e));
    follow();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    pad.addEventListener(type, (e) => {
      if (!fingers.delete(e.pointerId)) return;
      if (fingers.size) follow();
      else clear();
    });
  }
  return pad;
}

const SIDES = [['ArrowLeft', 'Rẽ trái', 'left'], ['ArrowRight', 'Rẽ phải', 'right']] as const;

/** Two buttons for the arrow keys. The thumb may slide from one to the other, and on a tablet each may have its own finger. */
function arrows(keys: Keys): HTMLElement {
  const buttons = SIDES.map(([, label, name]) => h('span', { class: 'thumb arrow', role: 'button', 'aria-label': label }, icon(name)));
  let held = -1;
  const hold = (side: number): void => {
    if (side === held) return;
    if (held >= 0) keys.release(SIDES[held][0]);
    if (side >= 0) keys.press(SIDES[side][0]);
    held = side;
    buttons.forEach((b, i) => b.classList.toggle('down', i === side));
  };
  return glass(buttons, true, (x, half) => {
    // Right between them the last one counts, or it would flutter.
    if (held < 0 || Math.abs(x) > half * 0.1) hold(x < 0 ? 0 : 1);
  }, () => hold(-1));
}

/** The wheel itself is drawn by the HUD. */
const wheelGlass = (keys: Keys): HTMLElement =>
  glass([icon('left'), icon('right')], false, (x, half) => keys.steer(wheelTurn(x, half)), () => keys.steer(0));

/** A stick for whoever walks: it comes up under the thumb, and pushed all the way it means running. */
export function walkControls(keys: Keys, ...more: HTMLElement[]): HTMLElement {
  const knob = h('i');
  const ring = h('span', { class: 'ring' }, knob);
  const pad = atOnce(h('div', { class: 'stick', 'aria-label': 'Cần đi bộ' }, ring));
  let finger: number | null = null;
  let [x, y] = [0, 0];
  const RADIUS = 52;
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (finger !== null && !e.isPrimary) return;
    finger = e.pointerId;
    pad.setPointerCapture(e.pointerId);
    [x, y] = display.at(e.clientX, e.clientY);
    const { left, top } = display.box(pad);
    ring.style.left = `${x - left}px`;
    ring.style.top = `${y - top}px`;
    pad.classList.add('held');
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    const [nx, ny] = display.at(e.clientX, e.clientY);
    const [dx, dy] = [nx - x, ny - y];
    const k = 1 / Math.max(RADIUS, Math.hypot(dx, dy));
    knob.style.transform = `translate(${(dx * k * RADIUS).toFixed(1)}px, ${(dy * k * RADIUS).toFixed(1)}px)`;
    keys.stick(dx * k, -dy * k);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    pad.addEventListener(type, (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      pad.classList.remove('held');
      ring.removeAttribute('style');
      knob.removeAttribute('style');
      keys.stick(0, 0);
    });
  }
  const hop = atOnce(h('button', { type: 'button', class: 'thumb round hop', 'aria-label': 'Nhảy lên', tabindex: -1 }, icon('up')));
  hop.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    hop.setPointerCapture(e.pointerId);
    keys.press('Space');
    hop.classList.add('down');
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    hop.addEventListener(type, () => {
      keys.release('Space');
      hop.classList.remove('down');
    });
  }
  return h('div', { class: 'touch walking' }, pad, hop, more);
}

/** Thumb controls. The buttons press the same keys as the keyboard. The throttle needs none: it holds itself (`Game.thumbs`). `items`: what one has in the pocket takes the place of N2O. */
/** `view`: shows the road from somewhere else. */
export function touchControls(keys: Keys, wheel: boolean, items: boolean, view: () => void, ...more: HTMLElement[]): HTMLElement {
  const button = (code: string, cls: string, label: string, content: Node | string): HTMLElement => {
    const el = atOnce(h('button', { type: 'button', class: `thumb ${cls}`, 'aria-label': label, tabindex: -1 }, content));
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
  return h('div', { class: wheel ? 'touch' : 'touch arrows' },
    wheel ? wheelGlass(keys) : arrows(keys),
    h('div', { class: 'actions' },
      button('ShiftLeft', 'round drift', 'Drift', 'Drift'),
      items ? button('ControlLeft', 'round nitro', 'Xài món đồ', 'Xài') : button('ControlLeft', 'round nitro', 'Xả N2O', icon('bottle')),
      button('ArrowDown', 'round brake', 'Phanh', 'Phanh'),
      button('KeyH', 'round horn', 'Bấm còi', icon('horn')),
    ),
    button('KeyR', 'round reset', 'Đưa xe về đường', icon('reset')),
    h('button', { type: 'button', class: 'thumb round view', 'aria-label': 'Đổi góc nhìn', tabindex: -1, onclick: view }, icon('view')),
    more,
  );
}
