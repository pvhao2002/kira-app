import { trackOf } from './maps';
import { distance, PLACES } from './places';

/** The next place along the road from `s`, or null when the road ends before it. */
export function ahead(map: number, s: number): { name: string; metres: number } | null {
  const track = trackOf(map);
  let next: { name: string; metres: number } | null = null;
  for (const p of PLACES[map]) {
    const metres = distance(track, s, p.s);
    if (metres < (next?.metres ?? Infinity)) next = { name: p.name, metres };
  }
  return next;
}
