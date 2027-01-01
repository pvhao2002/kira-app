import { MAPS } from '../sim/maps';

/** What a race has to say for the tasks of the day. */
export interface RaceFacts {
  map: number;
  finished: boolean;
  /** 1 for the winner. */
  rank: number;
  field: number;
  /** Seconds. */
  drift: number;
  nitros: number;
  walls: number;
}

export interface Daily {
  /** The day `done` belongs to. */
  day: number;
  /** How far each of its tasks is. */
  done: number[];
  /** Days in a row with a finished task, and the last of them. */
  streak: number;
  last: number;
}

export interface Task {
  text: string;
  goal: number;
  gain(r: RaceFacts): number;
}

export const TASK_COINS = 150;
export const ALL_COINS = 300;

const POOL: readonly Task[] = [
  { text: 'Drift tổng cộng 20 giây', goal: 20, gain: (r) => r.drift },
  { text: 'Xả N2O 6 lần', goal: 6, gain: (r) => r.nitros },
  { text: 'Về nhất một trận', goal: 1, gain: (r) => Number(r.finished && r.rank === 1 && r.field > 1) },
  { text: 'Về đích mà không đụng rào lần nào', goal: 1, gain: (r) => Number(r.finished && r.walls === 0) },
  { text: 'Chạy xong 3 trận', goal: 3, gain: (r) => Number(r.finished) },
];

/** Days since 1970 on a calendar in Vietnam, where the day is the same for everyone. */
export const dayOf = (now: number): number => Math.floor((now + 7 * 3_600_000) / 86_400_000);

/** Days the calendar goes back, today included. */
const SHOWN_DAYS = 14;
export const calendar = (today: number): number[] => Array.from({ length: SHOWN_DAYS }, (_, i) => today - SHOWN_DAYS + 1 + i);
/** 31/12 */
export const dateOf = (day: number): string => {
  const date = new Date(day * 86_400_000);
  return `${date.getUTCDate()}/${date.getUTCMonth() + 1}`;
};

/** A time on the street of that day: the fastest one stays as long as the calendar shows it. */
export function noteDay(days: Record<string, number>, day: number, ms: number, today: number): void {
  days[day] = Math.min(ms, days[day] ?? Infinity);
  for (const old of Object.keys(days)) if (Number(old) <= today - SHOWN_DAYS) delete days[old];
}

/** From one day to the next: a step that comes by every street before it comes by one again. */
const STEP = ((): number => {
  const common = (a: number, b: number): number => (b ? common(b, a % b) : a);
  let step = 8;
  while (common(step, MAPS.length) > 1) step++;
  return step;
})();

/** Every street once in as many days as there are streets, neighbours far apart. */
export const streetOf = (day: number): number => (day * STEP + 3) % MAPS.length;

export function tasksOf(day: number): Task[] {
  const street = streetOf(day);
  const n = POOL.length;
  const a = day % n;
  const b = (a + 1 + (Math.floor(day / n) % (n - 1))) % n;
  return [{ text: `Về đích ở ${MAPS[street].name}`, goal: 1, gain: (r) => Number(r.finished && r.map === street) }, POOL[a], POOL[b]];
}

export const newDaily = (): Daily => ({ day: 0, done: [0, 0, 0], streak: 0, last: 0 });

/** What is done today. */
export const doneOn = (d: Daily, day: number): number[] => (d.day === day ? d.done : [0, 0, 0]);
/** The streak as it stands today: it holds until a whole day has passed without a task. */
export const streakOn = (d: Daily, day: number): number => (day - d.last <= 1 ? d.streak : 0);
/** Coins for a day in a streak, more each day for a week. */
export const bonusOf = (streak: number): number => 50 * Math.min(streak, 7);

/** Counts a race in. Returns the coins it has brought, and what for. */
export function playDaily(d: Daily, day: number, r: RaceFacts): { coins: number; lines: string[] } {
  const before = [...doneOn(d, day)];
  const tasks = tasksOf(day);
  d.day = day;
  d.done = tasks.map((t, i) => Math.min(t.goal, before[i] + Math.max(0, t.gain(r))));
  const lines: string[] = [];
  let coins = 0;
  const pay = (text: string, n: number): void => {
    coins += n;
    lines.push(`${text}: +${n} xu`);
  };
  const full = (done: number[]): number => done.filter((n, i) => n >= tasks[i].goal).length;
  tasks.forEach((t, i) => {
    if (d.done[i] >= t.goal && before[i] < t.goal) pay(t.text, TASK_COINS);
  });
  if (lines.length && full(d.done) === tasks.length) pay('Đủ ba nhiệm vụ', ALL_COINS);
  if (lines.length && d.last !== day) {
    d.streak = streakOn(d, day) + 1;
    d.last = day;
    pay(`Chuỗi ${d.streak} ngày`, bonusOf(d.streak));
  }
  return { coins, lines };
}
