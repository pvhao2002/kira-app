/** localStorage wrappers: every access may throw (private mode, quota, disabled storage). */

export const SAVED_KEY = 'kira-share:saved';
export const SOLVED_KEY = 'kira-share:solved';
export const KNOWN_KEY = 'kira-share:known';
export const THEME_KEY = 'kira-share:theme';

export type IdListKey = typeof SAVED_KEY | typeof SOLVED_KEY | typeof KNOWN_KEY;
export type Theme = 'light' | 'dark';

/** Fallback when localStorage throws: choices then last for this page view. */
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string): void {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: `memory` keeps it for this page view.
  }
}

/** Post ids stored under a key (saved, solved Java problems, known flashcards), newest first. */
export function loadIds(key: IdListKey): string[] {
  const raw = read(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Sets whether an id is in the list; returns the new state. */
export function setId(key: IdListKey, id: string, on: boolean): boolean {
  const ids = loadIds(key).filter((x) => x !== id);
  if (on) ids.unshift(id);
  write(key, JSON.stringify(ids));
  return on;
}

/** Adds or removes an id; returns whether it is in the list afterwards. */
export function toggleId(key: IdListKey, id: string): boolean {
  return setId(key, id, !loadIds(key).includes(id));
}

export function loadTheme(): Theme | null {
  const value = read(THEME_KEY);
  return value === 'light' || value === 'dark' ? value : null;
}

export function saveTheme(theme: Theme): void {
  write(THEME_KEY, theme);
}
