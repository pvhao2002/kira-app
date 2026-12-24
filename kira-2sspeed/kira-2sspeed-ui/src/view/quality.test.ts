import { describe, expect, it } from 'vitest';
import { Governor, pixelRatio, startStep, STEPS } from './quality';

/** Feeds `seconds` of frames at a steady rate; returns every step it changed to. */
function play(g: Governor, fps: number, seconds: number): number[] {
  const seen: number[] = [];
  for (let i = 0; i < Math.round(fps * seconds); i++) {
    const step = g.frame(1000 / fps);
    if (step !== null) seen.push(step);
  }
  return seen;
}

describe('automatic quality', () => {
  it('drops one step after three slow seconds, not after two', () => {
    const g = new Governor(1);
    expect(play(g, 60, 5)).toEqual([]);
    expect(play(g, 40, 2)).toEqual([]);
    expect(play(g, 60, 2)).toEqual([]);
    expect(play(g, 40, 3.2)).toEqual([2]);
  });

  it('gives a new step time to settle before judging it', () => {
    const g = new Governor(1);
    play(g, 30, 3.2);
    expect(play(g, 34, 3)).toEqual([]);
    expect(play(g, 34, 5)).toEqual([3]);
  });

  it('stops at the last step', () => {
    const g = new Governor(STEPS.length - 1);
    expect(play(g, 20, 30)).toEqual([]);
  });

  it('does not count loading hitches or a hidden tab', () => {
    const g = new Governor(1);
    for (let i = 0; i < 40; i++) expect(g.frame(900)).toBeNull();
    play(g, 40, 2.1);
    g.pause();
    expect(play(g, 40, 2.1)).toEqual([]);
  });

  it('never goes up again by itself', () => {
    const g = new Governor(1);
    play(g, 40, 3.2);
    expect(play(g, 60, 60)).toEqual([]);
    expect(g.step).toBe(2);
  });

  it('puts things back when lowering does not help: a phone in power saving mode is capped at 30', () => {
    const g = new Governor(1);
    expect(play(g, 30, 3.2)).toEqual([2]);
    expect(play(g, 30, 8)).toEqual([1]);
    expect(play(g, 30, 60)).toEqual([]);
  });

  it('leaves a step the player chose alone', () => {
    const g = new Governor(0, true);
    expect(play(g, 15, 60)).toEqual([]);
  });
});

describe('resolution', () => {
  it('never draws more than the screen has, or more than the budget', () => {
    expect(pixelRatio(1280, 720, 1, 0)).toBe(1);
    expect(pixelRatio(390, 844, 3, 2)).toBeLessThanOrEqual(3);
    for (let step = 0; step < STEPS.length; step++) {
      for (const [w, h, dpr] of [[3840, 2160, 2], [1920, 1080, 1], [390, 844, 3], [844, 390, 3]]) {
        const r = pixelRatio(w, h, dpr, step);
        expect(r).toBeLessThanOrEqual(dpr);
        expect(w * h * r * r).toBeLessThanOrEqual(STEPS[step].pixels * 1.01);
      }
    }
  });

  it('starts lower on phones', () => {
    expect(startStep('auto', true)).toBeGreaterThan(startStep('auto', false));
    expect(startStep('cao', true)).toBe(0);
    expect(startStep('thap', false)).toBeGreaterThan(startStep('vua', false));
  });
});
