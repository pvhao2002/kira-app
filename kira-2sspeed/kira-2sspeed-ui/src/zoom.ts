/** Two taps this close, in milliseconds and pixels, mean "larger" to an iPhone. */
const QUICK = 350;
const NEAR = 40;

/**
 * Keeps the page at its size, where the styles (`touch-action`) and the viewport are not enough: some iPhones make it larger all
 * the same when somebody taps twice, and nobody finds the way back in the middle of a race.
 */
export function holdZoom(page: Document): () => void {
  let last = { at: -Infinity, x: 0, y: 0 };
  const lift = (e: TouchEvent): void => {
    const { clientX: x, clientY: y } = e.changedTouches[0];
    const twice = e.timeStamp - last.at < QUICK && Math.hypot(x - last.x, y - last.y) < NEAR;
    last = { at: e.timeStamp, x, y };
    if (!twice || !e.cancelable) return;
    const at = e.target as Element;
    // That would also take the click. The buttons of a race need none: they are pressed while the thumb is down.
    if (at.closest('a, button, input, label') && !at.closest('.actions')) return;
    e.preventDefault();
  };
  const pull = (e: Event): void => e.preventDefault();
  const undo: (() => void)[] = [];
  const on = (type: string, heard: (e: never) => void): void => {
    page.addEventListener(type, heard as EventListener, { passive: false });
    undo.push(() => page.removeEventListener(type, heard as EventListener));
  };
  on('touchend', lift);
  // Only Safari has these: two fingers that pull.
  on('gesturestart', pull);
  on('gesturechange', pull);
  return () => undo.forEach((fn) => fn());
}
