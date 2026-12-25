import type { StreetHead } from '../art/load';
import { locate, sample, type Spot, type Track } from '../sim/track';

/** Metres from the edge of the road to the kerb: from there on things stand on the pavement. */
export const KERB = 0.42;
/** The pavement is a kerb higher than the road, but where a side street comes in it is as low as the road. */
export const PAVED = 0.15;
const OPEN = 0.02;
/** Land begins half a metre behind the pavement, a little lower. */
export const BEHIND = 0.5;
export const LAND = 0.12;

/** What lies beside the road at a share of its way; side: 1 on the right, -1 on the left. */
export const kindAt = (head: Pick<StreetHead, 'sides'>, side: number, share: number): string =>
  (side < 0 ? head.sides.left : head.sides.right).find(([from, to]) => share >= from && share < to)?.[2] ?? 'houses';

/** Whether a side street comes in there; side: 1 on the right, -1 on the left. */
export const inLane = (head: Pick<StreetHead, 'lanes'>, side: number, s: number): boolean => head.lanes.some(([at, from, to]) => at === side && s > from && s < to);

/** How much higher than the road the pavement is, s metres along. */
export const footing = (head: Pick<StreetHead, 'lanes'>, side: number, s: number): number => (inLane(head, side, s) ? OPEN : PAVED);

/** How much higher than the road something stands that is at (x, z), about s metres along. */
export function floorAt(t: Track, head: Pick<StreetHead, 'lanes' | 'pave'>, x: number, z: number, s: number): number {
  const spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };
  locate(t, x, z, sample(t, Math.round(s / t.ds)), spot);
  const past = Math.abs(spot.d) - t.hw[spot.i];
  return past < KERB ? 0 : past > head.pave + BEHIND ? LAND : footing(head, Math.sign(spot.d), spot.s);
}
