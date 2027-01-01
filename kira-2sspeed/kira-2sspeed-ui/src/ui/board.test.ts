// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Board, SOON, THINK, type Offer } from './board';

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

  it('is taken by itself after a moment when the driver wants it so', () => {
    const { board, answer, title } = calling(true);
    expect(title()).toBe('Sắp tự nhận');
    board.step(SOON - 0.1);
    expect(answer).not.toHaveBeenCalled();
    board.step(0.2);
    expect(answer.mock.calls).toEqual([[true]]);
    expect(SOON).toBeLessThan(THINK);
  });

  it('can still be turned down in that moment', () => {
    const { answer, press } = calling(true);
    press('Từ chối');
    expect(answer.mock.calls).toEqual([[false]]);
  });

  it('is not taken for somebody who has left the wheel', () => {
    const { board, answer, title } = calling(true, false);
    expect(title()).toBe('Còn đó không?');
    board.step(SOON + 1);
    expect(answer).not.toHaveBeenCalled();
    board.step(THINK);
    expect(answer.mock.calls).toEqual([[false]]);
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

  it('counts for the offer that is there', () => {
    const { board, answer, title } = calling(false);
    board.step(1);
    board.toggle.click();
    expect(title()).toBe('Sắp tự nhận');
    board.step(SOON + 0.1);
    expect(answer.mock.calls).toEqual([[true]]);
  });

  it('gives time to think again when it is turned off', () => {
    const { board, answer, title } = calling(true);
    board.step(SOON - 0.5);
    board.toggle.click();
    expect(title()).toBe('Có cuốc mới');
    board.step(SOON);
    expect(answer).not.toHaveBeenCalled();
  });

  it('means that somebody is there after all', () => {
    const { board, answer } = calling(true, false);
    board.toggle.click();
    board.toggle.click();
    board.step(SOON + 0.1);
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
