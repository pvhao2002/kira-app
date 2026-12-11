import { afterEach, describe, expect, it, vi } from 'vitest';
import { KNOWN_KEY, loadIds, loadTheme, SAVED_KEY, saveTheme, setId, SOLVED_KEY, toggleId } from './storage';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('id lists', () => {
  it('toggles an id on and off, newest first', () => {
    expect(toggleId(SAVED_KEY, 'a')).toBe(true);
    expect(toggleId(SAVED_KEY, 'b')).toBe(true);
    expect(loadIds(SAVED_KEY)).toEqual(['b', 'a']);
    expect(toggleId(SAVED_KEY, 'a')).toBe(false);
    expect(loadIds(SAVED_KEY)).toEqual(['b']);
  });

  it('sets ids idempotently and keeps lists apart', () => {
    setId(KNOWN_KEY, 'x', true);
    setId(KNOWN_KEY, 'x', true);
    expect(loadIds(KNOWN_KEY)).toEqual(['x']);
    expect(loadIds(SOLVED_KEY)).toEqual([]);
    setId(KNOWN_KEY, 'x', false);
    expect(loadIds(KNOWN_KEY)).toEqual([]);
  });

  it('ignores corrupt or foreign data', () => {
    localStorage.setItem(SAVED_KEY, '{not json');
    expect(loadIds(SAVED_KEY)).toEqual([]);
    localStorage.setItem(SAVED_KEY, JSON.stringify(['ok', 3, null]));
    expect(loadIds(SAVED_KEY)).toEqual(['ok']);
  });

  it('survives storage that throws, keeping choices for the page view', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.resetModules();
    const fresh = await import('./storage');
    expect(fresh.loadIds(SAVED_KEY)).toEqual([]);
    expect(fresh.toggleId(SAVED_KEY, 'a')).toBe(true);
    expect(fresh.loadIds(SAVED_KEY)).toEqual(['a']);
    expect(fresh.toggleId(SAVED_KEY, 'a')).toBe(false);
    fresh.saveTheme('dark');
    expect(fresh.loadTheme()).toBe('dark');
  });
});

describe('theme', () => {
  it('stores only known values', () => {
    expect(loadTheme()).toBeNull();
    saveTheme('dark');
    expect(loadTheme()).toBe('dark');
    localStorage.setItem('kira-share:theme', 'neon');
    expect(loadTheme()).toBeNull();
  });
});
