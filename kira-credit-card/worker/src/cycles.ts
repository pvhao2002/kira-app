// The cycle rule: which statement is "current" for a card, when it is due, and whether it is paid.
// Pure functions over 'YYYY-MM-DD' strings; all arithmetic is done on UTC dates so no local time zone leaks in.

export type IsoDate = string; // YYYY-MM-DD
export type CycleMonth = string; // YYYY-MM
export type CycleState = 'WAITING' | 'OVERDUE' | 'PAID';

export interface Cycle {
  cycleMonth: CycleMonth;
  statementDate: IsoDate;
  dueDate: IsoDate;
}

export interface CycleView extends Cycle {
  state: CycleState;
  /** Days from today to the due date; negative = days overdue. */
  daysLeft: number;
}

export interface CardCycles {
  current: CycleView;
  overdue: CycleView[];
  nextStatementDate: IsoDate;
}

export interface CardSchedule {
  statementDay: number;
  dueDay: number;
  createdAt: string; // ISO UTC instant
}

const DAY_MS = 86_400_000;
const vnDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function todayInVietnam(now: Date): IsoDate {
  return vnDate.format(now); // en-CA formats as YYYY-MM-DD
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate(); // month is 1-based here
}

/** Day `day` of the month, clamped to the month's last day. */
function clampedDate(year: number, month: number, day: number): IsoDate {
  return `${year}-${pad(month)}-${pad(Math.min(day, daysInMonth(year, month)))}`;
}

function parseMonth(m: CycleMonth): [number, number] {
  const [y, mo] = m.split('-').map(Number);
  return [y, mo];
}

export function addMonths(m: CycleMonth, delta: number): CycleMonth {
  const [y, mo] = parseMonth(m);
  const idx = y * 12 + (mo - 1) + delta;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function cycleFor(month: CycleMonth, statementDay: number, dueDay: number): Cycle {
  const [y, mo] = parseMonth(month);
  const statementDate = clampedDate(y, mo, statementDay);
  // Due = the first date strictly after the statement whose day is dueDay (clamped).
  const sameMonthDue = clampedDate(y, mo, dueDay);
  let dueDate = sameMonthDue;
  if (sameMonthDue <= statementDate) {
    const [ny, nmo] = parseMonth(addMonths(month, 1));
    dueDate = clampedDate(ny, nmo, dueDay);
  }
  return { cycleMonth: month, statementDate, dueDate };
}

/** The cycle whose statement date is the latest one on or before `day`. */
function currentMonthOn(day: IsoDate, statementDay: number): CycleMonth {
  const month = day.slice(0, 7);
  const [y, mo] = parseMonth(month);
  return clampedDate(y, mo, statementDay) <= day ? month : addMonths(month, -1);
}

export function allowedMonths(card: CardSchedule, today: IsoDate): CycleMonth[] {
  const first = currentMonthOn(todayInVietnam(new Date(card.createdAt)), card.statementDay);
  const last = currentMonthOn(today, card.statementDay);
  const months: CycleMonth[] = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) months.push(m);
  return months.length ? months : [last];
}

function viewOf(cycle: Cycle, paid: boolean, today: IsoDate): CycleView {
  const daysLeft = daysBetween(today, cycle.dueDate);
  // Paid wins over late; the due day itself still counts as on time.
  const state: CycleState = paid ? 'PAID' : daysLeft >= 0 ? 'WAITING' : 'OVERDUE';
  return { ...cycle, state, daysLeft };
}

export function cardCycles(card: CardSchedule, paidMonths: Set<CycleMonth>, today: IsoDate): CardCycles {
  const months = allowedMonths(card, today);
  const currentMonth = months[months.length - 1];
  const view = (m: CycleMonth) =>
    viewOf(cycleFor(m, card.statementDay, card.dueDay), paidMonths.has(m), today);

  // Every unpaid older cycle stays listed, also one due today (when the due day is the statement day, a new
  // statement is issued on the old bill's due date).
  const overdue = months.slice(0, -1).map(view).filter((v) => v.state !== 'PAID');
  const next = cycleFor(addMonths(currentMonth, 1), card.statementDay, card.dueDay);
  return { current: view(currentMonth), overdue, nextStatementDate: next.statementDate };
}
