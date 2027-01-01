import { price } from './fares';
import { roadGates } from './gates';
import { MAPS, trackOf } from './maps';
import { distance, FAR, NEAR, PLACES } from './places';

/** The part of a way that lies on one street. */
export interface Leg {
  map: number;
  metres: number;
  /** The place whose gate leads on to the next street, null on the last one. */
  gate: number | null;
}

/** From a place on this street to one here or on another. */
export interface Errand {
  from: number;
  to: number;
  way: readonly Leg[];
  metres: number;
}

interface Spot {
  map: number;
  place: number;
}

/** At most so many gates, and so many metres. */
const GATES = 2;
const MOST = FAR * 1.5;
/** How often somebody wants to go to another street. */
const ELSEWHERE = 0.55;
/** Metres before a gate at which nobody can stop any more, and behind one. */
const ROOM = 60;
/** What a gate is worth, xu: to the next street, and out of town. */
const [NEXT_DOOR, OUT_OF_TOWN] = [10, 40];

/** Every way on from a point of a street over at most `left` gates, whoever wants to hear of it. */
function search(map: number, s: number, left: number, way: readonly Leg[], sum: number, found: (way: readonly Leg[], metres: number) => void): void {
  found(way, sum);
  if (left === 0) return;
  const t = trackOf(map);
  for (const g of roadGates(map)) {
    if (g.by === 'plane' || way.some((l) => l.map === g.to.map) || g.to.map === map) continue;
    const metres = distance(t, s, g.s);
    if (metres < ROOM || sum + metres > MOST) continue;
    const other = roadGates(g.to.map).find((o) => o.to.map === map)!;
    search(g.to.map, other.s, left - 1, [...way, { map, metres, gate: g.place }], sum + metres, found);
  }
}

/** The shortest way to drive, or null if it is too far. */
export function legs(from: Spot, to: Spot): readonly Leg[] | null {
  const goal = PLACES[to.map][to.place].s;
  let best: readonly Leg[] | null = null;
  let least = MOST;
  const start = PLACES[from.map][from.place].s;
  const at = (way: readonly Leg[]): number => (way.length ? roadGates(to.map).find((g) => g.to.map === way[way.length - 1].map)!.s : start);
  const visit = (map: number, s: number): void => search(map, s, GATES, [], 0, (way, sum) => {
    const on = way.length ? roadGates(way[way.length - 1].map).find((g) => g.place === way[way.length - 1].gate)!.to.map : from.map;
    if (on !== to.map) return;
    const metres = distance(trackOf(on), at(way), goal);
    if (metres < (way.length ? ROOM : 1) || sum + metres >= least) return;
    least = sum + metres;
    best = [...way, { map: on, metres, gate: null }];
  });
  visit(from.map, start);
  return best;
}

const ERRANDS = new Map<number, { here: Errand[]; away: Errand[] }>();

/** Everything somebody on this street may want. */
function errandsOf(map: number): { here: Errand[]; away: Errand[] } {
  let all = ERRANDS.get(map);
  if (all) return all;
  all = { here: [], away: [] };
  const near = new Set([map]);
  for (let k = 0; k < GATES; k++) for (const m of [...near]) for (const g of roadGates(m)) if (g.by !== 'plane') near.add(g.to.map);
  for (let from = 0; from < PLACES[map].length; from++) {
    for (const m of near) {
      for (let to = 0; to < PLACES[m].length; to++) {
        const way = m === map && to === from ? null : legs({ map, place: from }, { map: m, place: to });
        // Round over another street and back again is no errand.
        if (!way || (m === map && way.length > 1)) continue;
        const metres = way.reduce((sum, l) => sum + l.metres, 0);
        if (metres < NEAR || (way.length === 1 && metres > FAR)) continue;
        (way.length > 1 ? all.away : all.here).push({ from, to, way, metres });
      }
    }
  }
  ERRANDS.set(map, all);
  return all;
}

export function someErrand(map: number, random: () => number): Errand {
  const { here, away } = errandsOf(map);
  const list = away.length && (!here.length || random() < ELSEWHERE) ? away : here;
  return list[Math.floor(random() * list.length)];
}

/** What it pays. */
export function errandFee({ way, metres }: Errand, wheels: 2 | 4): number {
  let extra = 0;
  for (const { map, gate } of way) if (gate !== null) extra += roadGates(map).find((g) => g.place === gate)!.by === 'coach' ? OUT_OF_TOWN : NEXT_DOOR;
  return price(metres, wheels) + extra;
}

/** Where it ends, in words. */
export const goalOf = ({ way, to }: Pick<Errand, 'way' | 'to'>): { map: number; street: string; place: string } => {
  const { map } = way[way.length - 1];
  return { map, street: MAPS[map].name, place: PLACES[map][to].name };
};
