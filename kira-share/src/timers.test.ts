import { describe, expect, it } from 'vitest';
import { formatClock, splitDurations } from './timers';

describe('splitDurations', () => {
  it.each<[string, (string | { label: string; seconds: number })[]]>([
    ['Luộc trứng 8 phút, bóc vỏ.', ['Luộc trứng ', { label: '8 phút', seconds: 480 }, ', bóc vỏ.']],
    ['Kho mở vung 60–90 phút', ['Kho mở vung ', { label: '60–90 phút', seconds: 3600 }]],
    ['Ninh tiếp 3-4 giờ.', ['Ninh tiếp ', { label: '3-4 giờ', seconds: 10800 }, '.']],
    ['Ủ 1 tiếng rồi 5 phút nữa', ['Ủ ', { label: '1 tiếng', seconds: 3600 }, ' rồi ', { label: '5 phút', seconds: 300 }, ' nữa']],
    ['Để 20 giây cho trứng se mặt', ['Để 20 giây cho trứng se mặt']],
    ['Không có thời gian', ['Không có thời gian']],
    ['0 phút', ['0 phút']],
    ['Ngâm 48 giờ', ['Ngâm 48 giờ']],
    ['3 phúter', ['3 phúter']],
    ['Ninh 3–4 giờ, thả gia vị vào khoảng 45 phút cuối', ['Ninh ', { label: '3–4 giờ', seconds: 10800 }, ', thả gia vị vào khoảng 45 phút cuối']],
  ])('%s', (text, expected) => expect(splitDurations(text)).toEqual(expected));

  it('keeps all the original text', () => {
    const text = 'Đun 10 phút, hạ lửa 30–45 phút rồi nghỉ 1 giờ.';
    const joined = splitDurations(text)
      .map((p) => (typeof p === 'string' ? p : p.label))
      .join('');
    expect(joined).toBe(text);
  });
});

describe('formatClock', () => {
  it.each([
    [0, '0:00'],
    [59.2, '1:00'],
    [90, '1:30'],
    [600, '10:00'],
    [3725, '1:02:05'],
    [-5, '0:00'],
  ])('%s → %s', (s, expected) => expect(formatClock(s)).toBe(expected));
});
