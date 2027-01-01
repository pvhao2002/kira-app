/**
 * Tiny DOM builder. Text always goes in through text nodes, never innerHTML, so a player's name can never inject
 * markup.
 */
type Attrs = Record<string, string | number | boolean | undefined | ((event: never) => void)>;
export type Child = Node | string | number | null | undefined | false;

function fill<E extends Element>(el: E, attrs: Attrs, children: (Child | Child[])[]): E {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (typeof value === 'function') el.addEventListener(key.replace(/^on/, '').toLowerCase(), value as unknown as EventListener);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] =>
  fill(document.createElement(tag), attrs, children);

const ICONS = {
  up: 'M12 2 21 12H15.5V22H8.5V12H3Z',
  left: 'M2 12 12 3V8.5H22V15.5H12V21Z',
  right: 'M22 12 12 21V15.5H2V8.5H12V3Z',
  down: 'M12 22 3 12H8.5V2H15.5V12H21Z',
  back: 'M7 22V10a5 5 0 0 1 10 0v3h4.5L15.5 20 9.500 13H14v-3a2 2 0 0 0-4 0v12Z',
  chevron: 'M3 2H11L20 12 11 22H3L12 12Z',
  bottle: 'M9.500 1h5v3.200c2.200 1 3.500 3 3.500 5.300V21a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9.500C6 7.200 7.300 5.200 9.500 4.200Z',
  gear: 'M10 1h4l.7 3.100 2.100.9 2.700-1.700 2.800 2.800L20.600 8.800l.9 2.100L23 11v3l-3.100.9-.9 2.100 1.700 2.700-2.800 2.800-2.700-1.700-2.100.9L14 23h-4l-.7-3.100-2.100-.9-2.700 1.700-2.800-2.800L3.400 15.200l-.9-2.100L1 13v-3l3.100-.9.9-2.100L3.300 4.300l2.800-2.800 2.700 1.700 2.100-.9ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  rain: 'M12 1.500C9 6.500 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8.500-7-13.500Z',
  camera: 'M8 4l1.500-2h5L16 4h4a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM12 7.500a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
  mic: 'M12 1.500a3.800 3.800 0 0 1 3.800 3.800V11.500a3.800 3.800 0 0 1-7.600 0V5.300A3.800 3.800 0 0 1 12 1.500ZM4.500 10.500h2.500a5 5 0 0 0 10 0h2.500a7.500 7.500 0 0 1-6.200 7.400V20h3.200v2.500h-9V20h3.200v-2.100A7.500 7.500 0 0 1 4.500 10.500Z',
  horn: 'M1 9h3.500v6H1ZM6 10.300h6L21 3v18l-9-7.300H6Z',
  view: 'M12 5C6.500 5 2.500 8.500 1 12c1.500 3.500 5.500 7 11 7s9.500-3.500 11-7c-1.500-3.500-5.500-7-11-7ZM12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
  pause: 'M5 3h5v18H5ZM14 3h5v18h-5Z',
  check: 'M9.500 20.500 2 13l3.200-3.200 4.300 4.300L18.800 4 22 7.200Z',
  reset: 'M12 4V0L5 6l7 6V8a5 5 0 1 1-5 5H3a9 9 0 1 0 9-9Z',
  brake: 'M4 4h16v16H4Z',
  medal: 'M5 1h5l2 5 2-5h5l-4 8.500a7 7 0 1 1-6 0ZM12 11.500l1.400 2.900 3.100.4-2.300 2.200.6 3.100-2.800-1.500-2.800 1.500.6-3.100-2.300-2.200 3.100-.4Z',
  cup: 'M6 2h12v2h4v4a5 5 0 0 1-5 5 6 6 0 0 1-3.500 2.700V19H17v3H7v-3h3.500v-3.300A6 6 0 0 1 7 13 5 5 0 0 1 2 8V4h4ZM4.500 6.500V8A2.500 2.500 0 0 0 6 10.300V6.500ZM18 6.500v3.800A2.500 2.500 0 0 0 19.500 8V6.500Z',
  star: 'M12 1.500l3.200 6.800 7.300.9-5.400 5.100 1.400 7.400L12 18.100l-6.500 3.600 1.400-7.400L1.500 9.200l7.300-.9Z',
  walk: 'M13.500 1a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5ZM10 7 6 9.500V14h2.500v-3l1.500-1-1.500 7L4.500 22l2.300 1.500L11 18l1-3.500 2.500 2.500V23H17v-7l-3-3.500.8-3.500c1 1.500 2.500 2.500 4.700 2.700V9.200c-1.700-.2-2.700-1-3.500-2.200C15.300 6 14.500 6.500 13 6.500c-1 0-2 .1-3 .5Z',
  pin: 'M12 1a8 8 0 0 0-8 8c0 6 8 14 8 14s8-8 8-14a8 8 0 0 0-8-8ZM12 5.500a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7Z',
  hand: 'M7 11V4.500a1.500 1.500 0 0 1 3 0V10h1V2.500a1.500 1.500 0 0 1 3 0V10h1V4a1.500 1.500 0 0 1 3 0v8h.5l1-2.500a1.500 1.500 0 0 1 2.800 1L20 18a7 7 0 0 1-6.500 5H12c-3 0-4.500-1.500-6-4l-3-5.500a1.600 1.600 0 0 1 2.700-1.700L7 13.500Z',
  note: 'M9 2.500 21 1v15a3.700 3.700 0 1 1-3-3.600V6.600L12 7.400V19a3.700 3.700 0 1 1-3-3.600Z',
  wide: 'M2 2h8v3.500H5.500V10H2ZM22 2v8h-3.500V5.500H14V2ZM2 22v-8h3.500v4.500H10V22ZM22 22h-8v-3.500h4.500V14H22Z',
} as const;
export type Icon = keyof typeof ICONS;

const NS = 'http://www.w3.org/2000/svg';

/** A filled path; decoration only, the words next to it carry the meaning. */
export function shape(d: string, box: string, cls = 'icon'): SVGSVGElement {
  const svg = fill(document.createElementNS(NS, 'svg'), { viewBox: box, class: cls, 'aria-hidden': 'true', focusable: 'false' }, []);
  svg.append(fill(document.createElementNS(NS, 'path'), { d }, []));
  return svg;
}

export const icon = (name: Icon, cls = 'icon'): SVGSVGElement => shape(ICONS[name], '0 0 24 24', cls);

/** 65123 → 1:05.123 */
export function raceTime(ms: number, digits = 3): string {
  const t = Math.max(0, Math.floor(ms));
  const s = Math.floor(t / 1000) % 60;
  return `${Math.floor(t / 60_000)}:${s < 10 ? '0' : ''}${s}.${String(t % 1000).padStart(3, '0').slice(0, digits)}`;
}

const NUMBER = new Intl.NumberFormat('vi-VN');
export const count = (n: number): string => NUMBER.format(n);
