import { POINTS } from './cup';

/** The service knows them by their number: `Seat.team`. */
export const TEAMS = [{ name: 'Đỏ', color: '#e2322b' }, { name: 'Xanh', color: '#2f7fe6' }] as const;

/** For everybody in the team that wins. */
export const TEAM_COINS = 60;

interface Row {
  slot: number;
  ms: number | null;
  out?: boolean;
}

/** What the places are worth for each team, as in a cup. The smaller one counts as if it had as many people as the other. */
export function teamScore(rows: readonly Row[], teamOf: (slot: number) => number): [number, number] {
  const sum = [0, 0];
  const many = [0, 0];
  rows.forEach(({ slot, ms, out }, i) => {
    const team = teamOf(slot);
    many[team]++;
    if (ms !== null || out) sum[team] += POINTS[i] ?? 0;
  });
  const most = Math.max(...many);
  return sum.map((n, team) => (many[team] ? Math.round((n * most) / many[team]) : 0)) as [number, number];
}
