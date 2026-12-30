import { expect, it } from 'vitest';
import { bragLines, fit } from './brag';

it('says what happened, and nothing more', () => {
  const b = { name: 'Hào', map: 0, laps: 2, ms: 65_123, rank: 1, field: 8, vehicle: 'Sen 110', record: true };
  expect(bragLines(b)).toEqual({ time: '1:05.123', street: 'Nguyễn Huệ, 2 vòng', name: 'Hào', facts: 'Về nhất trong 8 xe, kỷ lục mới. Lái Sen 110.' });
  expect(bragLines({ ...b, rank: 3, record: false }).facts).toBe('Về thứ 3 trong 8 xe. Lái Sen 110.');
  expect(bragLines({ ...b, field: 1, record: false }).facts).toBe('Lái Sen 110.');
});

it('makes long words smaller until they fit', () => {
  const wide = (size: number): number => size * 10;
  expect(fit(wide, 80, 900)).toBe(80);
  expect(fit(wide, 120, 900)).toBe(90);
});
