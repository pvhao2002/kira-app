import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stepWithTimers, stopTimers, timerButton } from './timer';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  stopTimers();
  vi.useRealTimers();
});

describe('timerButton', () => {
  it('counts down from a deadline and finishes', () => {
    const button = timerButton({ label: '2 phút', seconds: 120 });
    expect(button.textContent).toBe('⏱ 2 phút');

    expect(button.getAttribute('aria-label')).toBe('Hẹn giờ 2 phút');
    button.click();
    expect(button.getAttribute('aria-label')).toBe('Huỷ hẹn giờ 2 phút đang chạy');
    expect(button.textContent).toBe('⏱ 2:00 — bấm để huỷ');

    vi.advanceTimersByTime(61_000);
    expect(button.textContent).toBe('⏱ 0:59 — bấm để huỷ');
    expect(button.getAttribute('aria-label')).toBe('Huỷ hẹn giờ 2 phút đang chạy');

    vi.advanceTimersByTime(60_000);
    expect(button.textContent).toBe('✓ Xong 2 phút!');
    expect(button.getAttribute('aria-label')).toBe('Hẹn giờ 2 phút');
    expect(button.classList.contains('done')).toBe(true);
  });

  it('cancels on a second click and can start again', () => {
    const button = timerButton({ label: '1 phút', seconds: 60 });
    button.click();
    button.click();
    expect(button.textContent).toBe('⏱ 1 phút');
    vi.advanceTimersByTime(120_000);
    expect(button.textContent).toBe('⏱ 1 phút');
    button.click();
    expect(button.textContent).toBe('⏱ 1:00 — bấm để huỷ');
  });

  it('keeps time from the deadline even when ticks are late', () => {
    let clock = 0;
    const button = timerButton({ label: '5 phút', seconds: 300 }, () => clock);
    button.click();
    clock = 200_000; // the tab slept: only one tick will run
    vi.advanceTimersByTime(1000);
    expect(button.textContent).toBe('⏱ 1:40 — bấm để huỷ');
  });

  it('stops every running timer on navigation', () => {
    const a = timerButton({ label: '1 phút', seconds: 60 });
    const b = timerButton({ label: '2 phút', seconds: 120 });
    a.click();
    b.click();
    stopTimers();
    expect([a.textContent, b.textContent]).toEqual(['⏱ 1 phút', '⏱ 2 phút']);
  });
});

describe('stepWithTimers', () => {
  it('turns durations into buttons and keeps the rest as text', () => {
    const parts = stepWithTimers('Luộc 8 phút rồi vớt ra.');
    expect(parts[0]).toBe('Luộc ');
    expect((parts[1] as HTMLButtonElement).textContent).toBe('⏱ 8 phút');
    expect(parts[2]).toBe(' rồi vớt ra.');
  });
});
