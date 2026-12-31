type Way = readonly [x: number, y: number];

const WAYS: Record<string, Way> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const GROUP = '[role="radiogroup"], [role="tablist"], [role="listbox"]';

/** How far it is from one box to another that way, or nothing if it does not lie there. What lies straight ahead comes before what lies beside. */
function distance(a: DOMRect, b: DOMRect, [x, y]: Way): number | null {
  const middle = (r: DOMRect): Way => [r.left + r.width / 2, r.top + r.height / 2];
  const [ax, ay] = middle(a);
  const [bx, by] = middle(b);
  const on = (bx - ax) * x + (by - ay) * y;
  const far = x ? Math.max(0, x > 0 ? b.left - a.right : a.left - b.right) : Math.max(0, y > 0 ? b.top - a.bottom : a.top - b.bottom);
  const beside = x ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
  // It has to begin further that way, not only have its middle there.
  const begins = x ? (x > 0 ? b.left > a.left + 1 : b.right < a.right - 1) : y > 0 ? b.top > a.top + 1 : b.bottom < a.bottom - 1;
  if (on <= 0 || !begins || (x && beside > far + a.height)) return null;
  return far + beside * 2 + (x ? Math.abs(by - ay) : Math.abs(bx - ax)) * 0.3;
}

/**
 * An arrow key moves the keyboard to the nearest button that way, so that Enter can press it. `first` gets it when nothing has it yet.
 * Returns what has it now, or null if the key was not for this.
 */
export function roam(root: HTMLElement, e: KeyboardEvent, first?: HTMLElement): HTMLElement | null {
  const way = WAYS[e.key];
  if (!way || e.ctrlKey || e.altKey || e.metaKey) return null;
  const from = document.activeElement;
  // Sideways these have a use for the arrows themselves.
  if (way[0] && from instanceof HTMLElement && from.matches('input, select, textarea')) return null;
  const all = [...root.querySelectorAll<HTMLElement>('button:not(:disabled, .turn), input:not(:disabled), select:not(:disabled), a[href]')]
    .map((el) => ({ el, box: el.getBoundingClientRect() })).filter(({ box }) => box.width > 0);
  let to: HTMLElement | undefined;
  if (!(from instanceof HTMLElement) || !root.contains(from) || from === root) to = first ?? all[0]?.el;
  else {
    const box = from.getBoundingClientRect();
    let best = Infinity;
    for (const { el, box: there } of all) {
      const d = el === from ? null : distance(box, there, way);
      if (d !== null && d < best) [best, to] = [d, el];
    }
    const group = to?.closest(GROUP);
    if (group && !group.contains(from)) to = group.querySelector<HTMLElement>('[aria-checked="true"], [aria-selected="true"]') ?? to;
  }
  if (!to) return null;
  e.preventDefault();
  to.focus();
  return to;
}
