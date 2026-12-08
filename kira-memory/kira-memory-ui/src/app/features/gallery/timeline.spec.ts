import {Media} from '../../core/api';
import {monthOf, monthRows} from './timeline';

const at = (id: number, takenAt: string) => ({id, takenAt} as Media);

describe('monthOf', () => {
  it('names the month in Vietnam time', () => {
    // 30/11 at 18:00 UTC is already 01/12 in Vietnam.
    expect(monthOf('2026-11-30T18:00:00Z')).toBe('Tháng 12 · 2026');
    expect(monthOf('2026-11-30T10:00:00Z')).toBe('Tháng 11 · 2026');
    expect(monthOf('2026-09-15T10:00:00Z')).toBe('Tháng 9 · 2026');
  });
});

describe('monthRows', () => {
  const list = [
    at(1, '2026-11-20T03:00:00Z'), at(2, '2026-11-12T03:00:00Z'), at(3, '2026-11-02T03:00:00Z'),
    at(4, '2026-10-30T03:00:00Z'), at(5, '2026-10-01T03:00:00Z'),
    at(6, '2025-12-24T03:00:00Z')
  ];

  it('starts a new row at each month and labels only its first row', () => {
    const rows = monthRows(list, 2);
    expect(rows.map(r => r.items.map(m => m.id))).toEqual([[1, 2], [3], [4, 5], [6]]);
    expect(rows.map(r => r.month)).toEqual(['Tháng 11 · 2026', null, 'Tháng 10 · 2026', 'Tháng 12 · 2025']);
  });

  it('returns no rows for no items', () => {
    expect(monthRows([], 3)).toEqual([]);
  });
});
