import type { Road } from '../road';
import { display } from '../screen';
import { MAPS } from '../sim/maps';
import { apply, css, FILTERS, type Filter } from '../tint';
import type { Orbit } from '../view/orbit';
import { h, icon } from './dom';
import { choices } from './parts';
import { openPicture } from './picture';

const SITE = 'speed.kira.id.vn';
const PLATE = '"Barlow Condensed", "Arial Narrow", sans-serif';
/** Pixels of the game that one press of an arrow key is worth. */
const STEP = 24;

/** Colours of the filter, and where that was. */
function develop(canvas: HTMLCanvasElement, filter: Filter, name: string): void {
  const c = canvas.getContext('2d')!;
  const { width, height } = canvas;
  if (filter.steps.length) {
    const picture = c.getImageData(0, 0, width, height);
    apply(picture.data, filter.steps);
    c.putImageData(picture, 0, 0);
  }
  const size = Math.round(height * 0.042);
  c.font = `700 ${size}px ${PLATE}`;
  c.textBaseline = 'alphabetic';
  c.shadowColor = 'rgb(12 27 51 / 70%)';
  c.shadowBlur = size * 0.4;
  c.fillStyle = '#fff';
  c.fillText(name, size, height - size);
  c.textAlign = 'right';
  c.fillText(SITE, width - size, height - size);
}

/** Over the picture while everything stands still: one finger walks round, two come closer. `done` is told once. */
export function cameraPage(road: Road, toast: (text: string) => void, shutter: () => void, done: () => void): HTMLElement {
  const orbit: Orbit = road.pose();
  document.getElementById('screen')!.style.setProperty('--look', 'none');
  const street = MAPS[road.place];
  let filter = FILTERS[0];
  const fingers = new Map<number, [number, number]>();
  const spread = (): number => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  const close = (): void => {
    road.unpose();
    el.remove();
    done();
  };
  const shoot = async (): Promise<void> => {
    trigger.disabled = true;
    shutter();
    // A canvas does not wait for a font as a page does.
    await document.fonts.load(`700 40px ${PLATE}`, street.name).catch(() => {});
    if (!el.isConnected) return;
    const canvas = road.take();
    canvas.className = 'brag shot';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Ảnh chụp ở ${street.name}`);
    develop(canvas, filter, street.name);
    await openPicture('Ảnh của bạn', canvas, `kira-2s-speed-${street.id}`, toast, () => {
      trigger.disabled = false;
      trigger.focus();
    });
  };
  const glass = h('div', { class: 'glass', 'aria-hidden': 'true' });
  const trigger = h('button', { type: 'button', class: 'shutter', 'aria-label': 'Chụp', onclick: () => void shoot() }, icon('camera'));
  const el = h('main', { class: 'camera', 'aria-label': 'Chụp ảnh' },
    glass,
    h('button', { type: 'button', class: 'btn back', onclick: close }, icon('back'), 'Quay lại'),
    h('p', { class: 'tip' }, 'Kéo để đi quanh xe, chụm để lại gần'),
    h('div', { class: 'tray' }, choices('Màu ảnh', FILTERS.map((f) => ({ value: f, label: f.name })), filter, (next) => {
      filter = next;
      document.getElementById('screen')!.style.setProperty('--look', css(next.steps) || 'none');
    }), trigger));

  glass.addEventListener('pointerdown', (e) => {
    glass.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, display.at(e.clientX, e.clientY));
  });
  glass.addEventListener('pointermove', (e) => {
    const from = fingers.get(e.pointerId);
    if (!from) return;
    const to = display.at(e.clientX, e.clientY);
    if (fingers.size === 1) orbit.drag(to[0] - from[0], to[1] - from[1]);
    const before = fingers.size === 2 ? spread() : 0;
    fingers.set(e.pointerId, to);
    if (before > 0) orbit.zoom(before / Math.max(1, spread()));
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) glass.addEventListener(type, (e) => fingers.delete(e.pointerId));
  glass.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.zoom(Math.exp(Math.sign(e.deltaY) * 0.1));
  }, { passive: false });
  const moves: Record<string, () => void> = {
    ArrowLeft: () => orbit.drag(-STEP, 0), ArrowRight: () => orbit.drag(STEP, 0), ArrowUp: () => orbit.drag(0, STEP), ArrowDown: () => orbit.drag(0, -STEP),
    '+': () => orbit.zoom(0.9), '=': () => orbit.zoom(0.9), '-': () => orbit.zoom(1.1), Escape: close, Backspace: close,
  };
  el.addEventListener('keydown', (e) => {
    if (!moves[e.key] || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    moves[e.key]();
  });
  return el;
}
