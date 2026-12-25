import { metres, type Track } from '../sim/track';

/** Metres of road per piece of the world, and on roads so long that there is always another piece in sight. */
const PIECE = 60;
const LONG_PIECE = 80;
const LONG = 4000;
/** The two sides of an avenue: two pieces whose middles are no farther apart than this are drawn as one. */
const BESIDE = 48;

export interface Cut {
  count: number;
  /** For every piece the one it is drawn with: itself, or an earlier one that lies beside it. */
  host: number[];
  /** The piece that draws what stands at s. */
  pieceOf(s: number): number;
}

/** Cuts a road into the pieces it is drawn in. Each piece costs the graphics card a handful of calls, whatever is in it. */
export function cutRoad(track: Track): Cut {
  const count = Math.max(1, Math.round(track.length / (track.length > LONG ? LONG_PIECE : PIECE)));
  const size = track.length / count;
  const middle = Array.from({ length: count }, (_, i) => Math.round((i + 0.5) * (track.n / count)) % track.n);
  const apart = (i: number, j: number): number => Math.hypot(track.x[middle[i]] - track.x[middle[j]], track.z[middle[i]] - track.z[middle[j]]);
  const host = middle.map((_, i) => i);
  for (let i = 0; i < count; i++) {
    let best = BESIDE;
    // Neighbours along the road are longer than that, so whatever is this close comes back on the other side.
    for (let j = 0; j < i; j++) {
      if (host[j] !== j || host.indexOf(j, j + 1) >= 0 || apart(i, j) >= best) continue;
      best = apart(i, j);
      host[i] = j;
    }
  }
  return { count, host, pieceOf: (s) => host[Math.min(count - 1, Math.floor(metres(track, s) / size))] };
}
