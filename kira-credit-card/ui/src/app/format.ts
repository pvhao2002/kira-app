import { CycleView } from './models';

/** 'YYYY-MM-DD' → 'dd/mm' without going through Date (no time-zone shifts). */
export function ddmm(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/** 'YYYY-MM' → 'mm/yyyy'. */
export function monthLabel(cycleMonth: string): string {
  const [y, m] = cycleMonth.split('-');
  return `${m}/${y}`;
}

export function dueText(c: CycleView): string {
  if (c.daysLeft < 0) return `Hạn ${ddmm(c.dueDate)} · trễ ${-c.daysLeft} ngày`;
  if (c.daysLeft === 0) return `Hạn ${ddmm(c.dueDate)} · hôm nay`;
  return `Hạn ${ddmm(c.dueDate)} · còn ${c.daysLeft} ngày`;
}

/** Short "how late" text for an older unpaid cycle. */
export function lateText(c: CycleView): string {
  if (c.daysLeft < 0) return `trễ ${-c.daysLeft} ngày`;
  if (c.daysLeft === 0) return 'hạn hôm nay';
  return `còn ${c.daysLeft} ngày`;
}

export const STATE_LABEL = { OVERDUE: 'Quá hạn', WAITING: 'Chờ trả', PAID: 'Đã trả' } as const;

// Accent hue per well-known bank; anything else gets a stable hue from its name.
const BANK_HUES: Record<string, number> = {
  vietcombank: 140, techcombank: 0, vpbank: 150, acb: 215, mb: 225, mbbank: 225, tpbank: 280, vib: 210,
  sacombank: 205, hsbc: 355, shinhan: 220, bidv: 185, vietinbank: 200, agribank: 345, hdbank: 10,
};

export function bankHue(bank: string): number {
  const key = bank.toLowerCase().replace(/\s+/g, '');
  if (key in BANK_HUES) return BANK_HUES[key];
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.codePointAt(0)!) % 360;
  return h;
}

export const COMMON_BANKS = [
  'Vietcombank', 'Techcombank', 'VPBank', 'ACB', 'MB', 'TPBank', 'VIB', 'Sacombank', 'HSBC', 'Shinhan', 'BIDV',
  'VietinBank',
];
