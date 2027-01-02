// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Board, THINK, type Offer } from './board';

const OFFER: Offer = { id: 0, name: 'Tèo', look: [0, 0, 0, 0, 0, 0, 0], from: 0, to: 1, metres: 900, fare: 50 };

/** The phone of a driver, with an offer on it. */
function calling(auto: boolean, here = true) {
  const changed = vi.fn();
  const answer = vi.fn();
  const board = new Board(0, auto, changed);
  board.offer(OFFER, 300, answer, here);
  return { board, changed, answer, title: () => board.el.querySelector('h2')!.textContent, press: (what: string) => [...board.el.querySelectorAll('button')].find((b) => b.textContent!.includes(what))!.click() };
}

describe('an offer on the phone of a driver', () => {
  it('lapses when nobody answers', () => {
    const { board, answer } = calling(false);
    board.step(THINK - 0.1);
    expect(answer).not.toHaveBeenCalled();
    board.step(0.2);
    expect(answer.mock.calls).toEqual([[false]]);
  });

  it('is taken at once when the driver wants it so', () => {
    const { board, answer } = calling(true);
    expect(answer.mock.calls).toEqual([[true]]);
    expect(board.el.textContent).toBe('');
    board.step(THINK + 1);
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it('is not taken for somebody who has left the wheel', () => {
    const { board, answer, title } = calling(true, false);
    expect(title()).toBe('Còn đó không?');
    board.step(THINK - 1);
    expect(answer).not.toHaveBeenCalled();
    board.step(2);
    expect(answer.mock.calls).toEqual([[false]]);
  });
});

describe('what an offer says', () => {
  const read = (o: Partial<Offer>): string => {
    const board = new Board(0);
    board.offer({ ...OFFER, ...o }, 300, () => {});
    return board.el.textContent!;
  };

  it('names the other street when it leads there', () => {
    const errand = { from: 0, to: 0, metres: 900, way: [{ map: 0, metres: 400, gate: 3 }, { map: 4, metres: 500, gate: null }] };
    expect(read({ errand, to: 0 })).toContain('Cột cờ Thủ NgữSang Bến Bạch Đằng');
    expect(read({})).not.toContain('Sang');
  });

  it('tells a meal from a passenger', () => {
    expect(read({ meal: 'Cơm tấm' })).toMatch(/Có đơn giao hàng.*Cơm tấm cho Tèo/);
  });
});

describe('the switch for it', () => {
  it('shows what it is set to and tells about a change', () => {
    const { board, changed } = calling(false);
    const { toggle } = board;
    expect([toggle.getAttribute('aria-pressed'), toggle.textContent]).toEqual(['false', 'Tự nhậnTắt']);
    toggle.click();
    expect([toggle.getAttribute('aria-pressed'), toggle.textContent]).toEqual(['true', 'Tự nhậnBật']);
    toggle.click();
    expect(changed.mock.calls).toEqual([[true], [false]]);
  });

  it('takes the offer that is there', () => {
    const { board, answer } = calling(false);
    board.step(1);
    board.toggle.click();
    expect(answer.mock.calls).toEqual([[true]]);
    board.step(THINK);
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it('means that somebody is there after all', () => {
    const { board, answer } = calling(true, false);
    board.toggle.click();
    expect(answer).not.toHaveBeenCalled();
    board.toggle.click();
    expect(answer.mock.calls).toEqual([[true]]);
  });

  it('changes nothing while no offer is there', () => {
    const { board, answer } = calling(false);
    board.clear();
    board.toggle.click();
    board.step(60);
    expect(answer).not.toHaveBeenCalled();
    expect(board.el.textContent).toBe('');
  });
});
