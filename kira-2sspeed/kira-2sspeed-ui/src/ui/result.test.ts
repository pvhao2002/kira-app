// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { resultPage, type Result } from './result';

const result = (over: Partial<Result> = {}): Result => ({
  map: 0, rows: [{ slot: 0, name: 'Hào', ms: 60_000, progress: 2 }], slot: 0, coins: 10, purse: 20, record: false, medal: 0, news: [], table: vi.fn(),
  again: { label: 'Đua lại', go: vi.fn() }, out: { label: 'Trang chính', go: vi.fn() }, ...over,
});

describe('the page after a race', () => {
  it('leads on to another street, where there is one to go to', () => {
    const go = vi.fn();
    const button = (r: Result): HTMLElement | undefined => [...resultPage(r).el.querySelectorAll('button')].find((b) => b.textContent === 'Đường khác');
    expect(button(result())).toBeUndefined();
    button(result({ other: go }))!.click();
    expect(go).toHaveBeenCalledOnce();
  });

  it('keeps the keyboard on the button that races again', () => {
    expect(resultPage(result({ other: vi.fn() })).focus!.textContent).toBe('Đua lại');
  });
});
