import {Media} from '../../core/api';

/** One virtual-scroll row: up to `cols` tiles of one month; the month's first row carries its name. */
export interface Row {
  month: string | null;
  items: Media[];
}

const monthFormat = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: 'numeric'});

/** "Tháng 11 · 2026": the month a photo was taken, in Vietnam time. */
export function monthOf(iso: string): string {
  const parts = monthFormat.formatToParts(new Date(iso));
  const get = (t: string) => parts.find(p => p.type === t)!.value;
  return `Tháng ${Number(get('month'))} · ${get('year')}`;
}

/**
 * The grid rows for a newest-first list: a month never shares a row with another, so each month starts on a fresh
 * row whose `month` names it; the month's later rows have `month: null`.
 */
export function monthRows(items: Media[], cols: number): Row[] {
  const rows: Row[] = [];
  let month: string | null = null;
  let row: Row | null = null;
  for (const item of items) {
    const m = monthOf(item.takenAt);
    if (m !== month) {
      month = m;
      row = {month: m, items: []};
      rows.push(row);
    } else if (row!.items.length === cols) {
      row = {month: null, items: []};
      rows.push(row);
    }
    row!.items.push(item);
  }
  return rows;
}
