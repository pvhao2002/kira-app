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

  it('says which team has won, and who was in which', () => {
    const rows = ['Hào', 'Tèo', 'Na', 'Tí'].map((name, slot) => ({ slot, name, ms: 60_000 + slot, progress: 2 }));
    const { el } = resultPage(result({ rows, teams: { score: [16, 13], of: (slot) => slot % 2 } }));
    expect(el.querySelector('h1')!.textContent).toBe('Đội Đỏ thắng 16\u00a0–\u00a013');
    expect(el.querySelector('h1 + p')!.textContent).toContain('Bạn ở đội Đỏ, hạng 1');
    expect([...el.querySelectorAll('tr')].map((tr) => tr.dataset.side)).toEqual(['0', '1', '0', '1']);
    expect(resultPage(result({ rows, teams: { score: [8, 8], of: () => 0 } })).el.querySelector('h1')!.textContent).toBe('Hòa 8\u00a0–\u00a08');
  });

  it('tells who was caught when somebody catches the others', () => {
    const rows = [
      { slot: 1, name: 'Tèo', ms: null, progress: 1, caught: 0, catches: 3 },
      { slot: 2, name: 'Na', ms: 83_400, progress: 2, caught: null, catches: 0 },
      { slot: 0, name: 'Hào', ms: null, progress: 1, caught: 45_000, catches: 1 },
    ];
    const head = (slot: number, more = rows): string => resultPage(result({ rows: more, slot })).el.querySelector('h1')!.textContent!;
    expect([head(1), head(2), head(0)]).toEqual(['Bắt được 3 người', 'Thoát rồi!', 'Bị bắt, bắt lại 1 người']);
    expect([...resultPage(result({ rows })).el.querySelectorAll('tr td:last-child')].map((td) => td.textContent)).toEqual(['Đi bắt từ đầu, bắt 3', 'Thoát, 1:23.4', 'Bị bắt lúc 0:45.0, bắt 1']);
  });

  it('is the usual one when the service says that nobody was after the others', () => {
    const { el } = resultPage(result({ rows: [{ slot: 0, name: 'Hào', ms: 60_000, progress: 2, caught: null, catches: 0 }] }));
    expect(el.querySelector('h1')!.textContent).toBe('Về nhất!');
  });

  it('keeps the keyboard on the button that races again', () => {
    expect(resultPage(result({ other: vi.fn() })).focus!.textContent).toBe('Đua lại');
  });
});
