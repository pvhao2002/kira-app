// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { clipFormat, endingOf } from './reel';

describe('the file a clip is written to', () => {
  it('is mp4 where the browser can write one, otherwise webm, and nothing where it cannot film a canvas', () => {
    expect(clipFormat(() => true)).toBeNull();
    Object.assign(HTMLCanvasElement.prototype, { captureStream: () => {} });
    expect(clipFormat((t) => /mp4|webm/.test(t))).toMatch(/^video\/mp4/);
    expect(clipFormat((t) => t.includes('webm'))).toMatch(/^video\/webm/);
    expect(clipFormat(() => false)).toBeNull();
    expect(clipFormat(undefined)).toBeNull();
  });

  it('is named after what it is', () => {
    expect(endingOf('video/mp4;codecs=avc1')).toBe('mp4');
    expect(endingOf('video/webm')).toBe('webm');
  });
});
