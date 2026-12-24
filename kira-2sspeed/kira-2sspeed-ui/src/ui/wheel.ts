import { h } from './dom';

const NS = 'http://www.w3.org/2000/svg';
const el = (name: string, attributes: Record<string, string | number>, ...children: Node[]): SVGElement => {
  const it = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attributes)) it.setAttribute(k, String(v));
  it.append(...children);
  return it;
};
const defs = (id: string, from: string, to: string): SVGElement =>
  el('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, el('stop', { offset: 0, 'stop-color': from }), el('stop', { offset: 1, 'stop-color': to }));

/** Three spokes, a flat bottom, a yellow mark at twelve o'clock. */
function carWheel(): SVGElement {
  const rim = 'M100 16 C148 16 184 52 184 100 C184 128 172 152 154 168 Q148 173 140 173 L60 173 Q52 173 46 168 C28 152 16 128 16 100 C16 52 52 16 100 16 Z';
  return el('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' },
    el('defs', {}, defs('rim', '#4a4e55', '#131518'), defs('spoke', '#c3c8cd', '#6f767d'), defs('hub', '#33373d', '#17191c')),
    el('path', { d: 'M34 92 L78 86 L78 112 L36 118 Z M166 92 L122 86 L122 112 L164 118 Z M88 122 L112 122 L116 168 L84 168 Z', fill: 'url(#spoke)', stroke: '#1b1e22', 'stroke-width': 2 }),
    el('path', { d: rim, fill: 'none', stroke: '#0a0b0d', 'stroke-width': 27 }),
    el('path', { d: rim, fill: 'none', stroke: 'url(#rim)', 'stroke-width': 22 }),
    el('path', { d: rim, fill: 'none', stroke: 'rgb(255 255 255 / 16%)', 'stroke-width': 3, transform: 'translate(100 96) scale(1.07) translate(-100 -96)' }),
    el('path', { d: 'M91 5.5 L109 5.5 L109 27 L91 27 Z', fill: '#ffc526' }),
    el('path', { d: 'M72 84 Q100 74 128 84 L126 118 Q100 132 74 118 Z', fill: 'url(#hub)', stroke: '#0a0b0d', 'stroke-width': 2 }),
    el('circle', { cx: 100, cy: 101, r: 11, fill: 'none', stroke: '#c3c8cd', 'stroke-width': 3 }),
    el('path', { d: 'M94 103 L100 95 L106 103', fill: 'none', stroke: '#c3c8cd', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  );
}

/** The bars of a scooter as its rider sees them: grips, levers, mirrors, the round dial. */
function handlebar(): SVGElement {
  const side = (): SVGElement[] => [
    el('path', { d: 'M62 104 L40 101', stroke: '#6f767d', 'stroke-width': 9, 'stroke-linecap': 'round' }),
    el('path', { d: 'M44 101 L7 109', stroke: '#0a0b0d', 'stroke-width': 21, 'stroke-linecap': 'round' }),
    el('path', { d: 'M44 101 L7 109', stroke: 'url(#grip)', 'stroke-width': 16, 'stroke-linecap': 'round' }),
    el('path', { d: 'M55 88 Q34 82 10 89', stroke: '#aeb4ba', 'stroke-width': 5, 'stroke-linecap': 'round', fill: 'none' }),
    el('path', { d: 'M56 92 Q50 64 36 50', stroke: '#26292d', 'stroke-width': 4, fill: 'none' }),
    el('ellipse', { cx: 30, cy: 40, rx: 20, ry: 14, fill: '#15171a' }),
    el('ellipse', { cx: 30, cy: 40, rx: 16, ry: 10.5, fill: 'url(#glass)' }),
  ];
  return el('svg', { viewBox: '0 0 200 160', 'aria-hidden': 'true' },
    el('defs', {}, defs('grip', '#4a4e55', '#17191c'), defs('glass', '#d9e6f2', '#7f95ab'), defs('cowl', '#3d434a', '#15171a')),
    el('g', {}, ...side()), el('g', { transform: 'translate(200 0) scale(-1 1)' }, ...side()),
    el('path', { d: 'M52 112 Q56 78 100 76 Q144 78 148 112 Q136 134 100 136 Q64 134 52 112 Z', fill: 'url(#cowl)', stroke: '#0a0b0d', 'stroke-width': 3 }),
    el('circle', { cx: 100, cy: 104, r: 21, fill: '#0a0d12', stroke: '#c3c8cd', 'stroke-width': 3 }),
    el('path', { d: 'M86 113 A16 16 0 1 1 114 113', fill: 'none', stroke: '#ffc526', 'stroke-width': 4, 'stroke-linecap': 'round' }),
    el('path', { d: 'M100 104 L108 95', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round' }),
  );
}

/** Degrees at full lock. */
const LOCK = { 2: 26, 4: 100 } as const;

/** The steering wheel, or a scooter's handlebar, in the corner of the race. It turns with the front wheels. */
export class Wheel {
  readonly el: HTMLElement;
  private readonly turning: HTMLElement;
  private shown = 0;

  constructor(private readonly wheels: 2 | 4) {
    this.turning = h('span', {}, wheels === 2 ? handlebar() : carWheel());
    this.el = h('div', { class: wheels === 2 ? 'wheel handlebar' : 'wheel', role: 'img', 'aria-label': wheels === 2 ? 'Tay lái' : 'Vô lăng' }, this.turning);
  }

  /** `turn`: 1 is all the way to the left. */
  set(turn: number): void {
    const angle = Math.round(-turn * LOCK[this.wheels]);
    if (angle === this.shown) return;
    this.shown = angle;
    this.turning.style.transform = `rotate(${angle}deg)`;
  }
}
