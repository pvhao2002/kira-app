import { h } from '../dom';
import { loadIds, toggleId, type IdListKey } from '../storage';

/** Shows `text` on a button for a moment, then puts its label back; screen readers hear it via #sr-status. */
export function flash(button: HTMLElement, text: string, restore: string): void {
  button.textContent = text;
  document.getElementById('sr-status')?.replaceChildren(text);
  setTimeout(() => (button.textContent = restore), 1800);
}

/** A pressed/unpressed button bound to one id in a stored list (saved, solved…). */
export function idToggle(key: IdListKey, id: string, labels: { on: string; off: string }): HTMLElement {
  const button = h('button', { class: 'btn', type: 'button' });
  const paint = (on: boolean) => {
    button.textContent = on ? labels.on : labels.off;
    button.setAttribute('aria-pressed', String(on));
  };
  paint(loadIds(key).includes(id));
  button.addEventListener('click', () => paint(toggleId(key, id)));
  return button;
}

/** Native share sheet where there is one (phones), otherwise copies the link. */
export function shareButton(title: string, url: string): HTMLElement {
  const label = '↗ Chia sẻ';
  const button = h('button', { class: 'btn ghost', type: 'button' }, label);
  button.addEventListener('click', async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
      } catch {
        // Closing the share sheet rejects too; nothing to report.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      flash(button, 'Đã chép link ✓', label);
    } catch {
      flash(button, 'Không chép được', label);
    }
  });
  return button;
}

let wakeLock: WakeLockSentinel | null = null;

/** Lets the screen sleep again; called on every route change. */
export function releaseWakeLock(): void {
  void wakeLock?.release().catch(() => undefined);
  wakeLock = null;
}

/** "Cooking mode": keeps the screen on while a recipe is open. Hidden where unsupported. */
export function cookModeButton(): HTMLElement | null {
  if (!('wakeLock' in navigator)) return null;
  const button = h('button', { class: 'btn ghost', type: 'button' });
  const paint = (on: boolean) => {
    button.textContent = on ? '☀ Màn hình luôn sáng: bật' : '☀ Giữ màn hình sáng';
    button.setAttribute('aria-pressed', String(on));
  };
  paint(false);
  button.addEventListener('click', async () => {
    if (wakeLock) {
      releaseWakeLock();
      paint(false);
      return;
    }
    try {
      const lock = await navigator.wakeLock.request('screen');
      wakeLock = lock;
      // The browser drops the lock when the tab is hidden; show that honestly.
      lock.addEventListener('release', () => {
        if (wakeLock === lock) wakeLock = null;
        paint(false);
      });
      paint(true);
    } catch {
      flash(button, 'Trình duyệt không cho phép', '☀ Giữ màn hình sáng');
    }
  });
  return button;
}

export function printButton(): HTMLElement {
  return h('button', { class: 'btn ghost', type: 'button', onClick: () => window.print() }, '🖨 In công thức');
}
