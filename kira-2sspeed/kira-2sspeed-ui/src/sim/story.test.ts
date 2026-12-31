import { describe, expect, it } from 'vitest';
import type { Racer } from './race';
import { gapOf, Story } from './story';

const DT = 1 / 60;
const go = (story: Story, rank: number, seconds: number): string[] => {
  const heard: string[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const cue = story.step(DT, rank);
    if (cue) heard.push(cue);
  }
  return heard;
};

describe('the story of a race', () => {
  it('tells a place won from a place lost, and the first one from the others', () => {
    const story = new Story();
    expect(go(story, 5, 3)).toEqual([]);
    expect(go(story, 4, 3)).toEqual(['pass']);
    expect(go(story, 1, 3)).toEqual(['lead']);
    expect(go(story, 2, 3)).toEqual(['lost']);
  });

  it('waits until a place is really won: side by side it changes all the time', () => {
    const story = new Story();
    go(story, 3, 2);
    const heard: string[] = [];
    for (let i = 0; i < 20; i++) heard.push(...go(story, i % 2 ? 3 : 2, 0.3));
    expect(heard).toEqual([]);
    expect(go(story, 2, 2)).toEqual(['pass']);
  });

  it('has nothing to say to who is alone', () => {
    expect(go(new Story(), 1, 60)).toEqual([]);
  });
});

describe('the gap', () => {
  const at = (slot: number, progress: number, over: Partial<Racer> = {}): Racer => ({ slot, progress, finishMs: null, remote: false, ...over });

  it('is the one to the next in front, in seconds at this speed', () => {
    const order = [at(3, 1.1), at(0, 1.05), at(2, 1)];
    expect(gapOf(order, 0, 1000, 25)).toEqual({ slot: 3, seconds: expect.closeTo(2, 5) });
  });

  it('is the lead over the second for the first', () => {
    expect(gapOf([at(0, 1.05), at(2, 1)], 0, 1000, 25)).toEqual({ slot: 2, seconds: expect.closeTo(-2, 5) });
  });

  it('is none for who is alone, nor to somebody who is home or out', () => {
    expect(gapOf([at(0, 1)], 0, 1000, 25)).toBeNull();
    expect(gapOf([at(1, 2, { finishMs: 60_000 }), at(0, 1)], 0, 1000, 25)).toBeNull();
    expect(gapOf([at(0, 1), at(1, 0.4, { out: 9000 })], 0, 1000, 25)).toBeNull();
  });

  it('does not run away while the vehicle stands still', () => {
    expect(gapOf([at(1, 1.03), at(0, 1)], 0, 1000, 0)!.seconds).toBeLessThan(3);
  });
});
