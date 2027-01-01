// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Voice } from '../net/voice';
import { Talk } from './talk';

const names = ['Hào', 'Trâm', 'Bi'];

describe('the microphone button', () => {
  let state: Voice['state'];
  let speaking: number[];
  let unreachable: number[];
  const toggle = vi.fn();
  const off = vi.fn();
  const quiet = vi.fn();
  let talk: Talk;
  const text = (q: string): string => talk.el.querySelector(q)!.textContent!;
  beforeEach(() => {
    state = 'off';
    speaking = unreachable = [];
    vi.clearAllMocks();
    const voice = { get state() { return state; }, speaking: () => speaking, unreachable: () => unreachable, toggle, off } as unknown as Voice;
    talk = new Talk(voice, (slot) => names[slot], 0, quiet);
  });

  it('says what it does next', () => {
    const button = talk.el.querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Bật micro nói chuyện');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    button.click();
    expect(toggle).toHaveBeenCalledTimes(1);
    state = 'on';
    talk.draw();
    expect(button.getAttribute('aria-label')).toBe('Tắt micro');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    state = 'muted';
    talk.draw();
    expect(button.getAttribute('aria-label')).toBe('Bật lại micro');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('offers to leave the talk only to those who are in it', () => {
    const leave = talk.el.querySelector<HTMLButtonElement>('.hang')!;
    expect(leave.hidden).toBe(true);
    state = 'muted';
    talk.draw();
    expect(leave.hidden).toBe(false);
    leave.click();
    expect(off).toHaveBeenCalled();
  });

  it('names who speaks, and makes the game quieter for the others only', () => {
    state = 'on';
    speaking = [0];
    talk.draw();
    expect(text('ul')).toBe('');
    expect(talk.el.querySelector('button')!.classList.contains('loud')).toBe(true);
    expect(quiet).toHaveBeenLastCalledWith(false);
    speaking = [0, 1];
    talk.draw();
    expect(text('ul')).toBe('Trâm');
    expect(quiet).toHaveBeenLastCalledWith(true);
    state = 'off';
    speaking = [];
    talk.draw();
    expect(quiet).toHaveBeenLastCalledWith(false);
  });

  it('says to whom no way leads', () => {
    state = 'on';
    unreachable = [2];
    talk.draw();
    expect(text('ul')).toBe('Không nối được tiếng với Bi');
  });
});
