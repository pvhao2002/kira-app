import { clamp, lerp } from './math';

/** Where a map stands in the picker; `long`: a whole way across the city. */
export type City = 'sg' | 'hn' | 'long';

/**
 * How a road is painted: `two` ways with a yellow line between them, `one` way with white lanes only, `fast` the same where
 * nobody walks across, `pass` like `two`, but over a mountain, where nobody walks across either, `bare` without lines.
 */
export type Paint = 'two' | 'one' | 'fast' | 'pass' | 'bare';

export interface MapDef {
  id: string;
  city: City;
  name: string;
  /** One line for the map picker. */
  note: string;
  level: 1 | 2 | 3 | 4 | 5;
  laps: number;
  /** The road has two ends: driven once, from one to the other. */
  open?: true;
  /** Road width: [fraction of the road, metres], eased in between. Eight vehicles stand abreast at the start line. */
  widths: [at: number, width: number][];
  /**
   * The centre line: `120` a straight in metres, `L90@40` / `R90@40` an arc (degrees @ radius). A loop has exactly two `*`,
   * straights whose lengths are solved so that the lap closes; they must not point the same way. An open road has none.
   */
  path: string;
  /** Height profile: [fraction of the road, metres], straight slopes in between. */
  heights: [at: number, y: number][];
  /** Boost pads: [fraction of the road, metres right of the centre line]. */
  pads: [at: number, side: number][];
  /** What is painted on the road from a fraction of it onwards; all of it is `two` when nothing is said. */
  lines?: [from: number, Paint][];
}

export interface Pad {
  s: number;
  d: number;
  /** Half width and half length. */
  hw: number;
  hl: number;
}

/** Evenly spaced samples of the centre line. Travel direction (tx, tz); right-hand side (-tz, tx). */
export interface Track {
  n: number;
  ds: number;
  /** Once round a loop, or from the first sample of an open road to its last. */
  length: number;
  open: boolean;
  /** Metres from sample 0 to the start line, and from there to the finish. A loop starts at 0 and is as long as its lap. */
  start: number;
  span: number;
  /** Half width of the road at every sample. */
  hw: Float32Array;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  tx: Float32Array;
  tz: Float32Array;
  /** Curvature in 1/m, positive when the road turns left. */
  k: Float32Array;
  pads: Pad[];
}

/** Where a point is relative to the road. */
export interface Spot {
  /** Nearest sample. */
  i: number;
  /** Metres along the road, 0 ≤ s < length. */
  s: number;
  /** Metres right of the centre line. */
  d: number;
  /** Road height and slope (dy/ds) there. */
  y: number;
  slope: number;
  /** Metres beyond an end of an open road, negative before its first sample. */
  over: number;
}

const STEP = 2;
/** Corners and slopes are eased by a Gaussian this wide (metres), so neither steering nor the road ever jumps. */
const EASE = 7;
const MIN_FREE = 10;
/** Road behind the start line and behind the finish of an open road: room to stand and to stop. */
export const LEAD = 45;
export const RUNOUT = 190;

/** The sample at index `i`: round the lap, or held at the ends of an open road. */
export const sample = (t: Track, i: number): number => (t.open ? clamp(i, 0, t.n - 1) : ((i % t.n) + t.n) % t.n);

/** The same for metres. */
export const metres = (t: Track, s: number): number => (t.open ? clamp(s, 0, t.length) : ((s % t.length) + t.length) % t.length);

/** Laps done at `s`: on a loop, where every lap passes there, the number nearest to `near`. */
export function progressAt(t: Track, s: number, near: number): number {
  const p = (s - t.start) / t.span;
  return t.open ? p : p + Math.round(near - p);
}

interface Piece {
  length: number;
  /** Signed change of heading, left positive. */
  turn: number;
  free: boolean;
}

function parsePath(def: MapDef): Piece[] {
  const pieces = def.path.trim().split(/\s+/).map((token): Piece => {
    if (token === '*') return { length: 0, turn: 0, free: true };
    const arc = /^([LR])(\d+)@(\d+)$/.exec(token);
    if (arc) {
      const angle = (Number(arc[2]) * Math.PI) / 180;
      return { length: angle * Number(arc[3]), turn: arc[1] === 'L' ? angle : -angle, free: false };
    }
    if (!/^\d+$/.test(token)) throw new Error(`Map ${def.id}: cannot read "${token}"`);
    return { length: Number(token), turn: 0, free: false };
  });
  const loose = pieces.filter((p) => p.free).length;
  if (def.open) {
    if (loose) throw new Error(`Map ${def.id}: an open road has no free straights`);
    return pieces;
  }
  if (loose !== 2) throw new Error(`Map ${def.id}: needs exactly two free straights`);
  const turns = pieces.reduce((sum, p) => sum + p.turn, 0) / (Math.PI * 2);
  if (Math.abs(turns - Math.round(turns)) > 1e-6) throw new Error(`Map ${def.id}: heading does not close`);

  // The fixed pieces leave a gap; the two free straights must cancel it: a·u1 + b·u2 = -gap.
  let yaw = 0;
  let gx = 0;
  let gz = 0;
  const free: { piece: Piece; ux: number; uz: number }[] = [];
  for (const p of pieces) {
    if (p.free) {
      free.push({ piece: p, ux: Math.sin(yaw), uz: Math.cos(yaw) });
    } else if (p.turn === 0) {
      gx += Math.sin(yaw) * p.length;
      gz += Math.cos(yaw) * p.length;
    } else {
      const r = p.length / p.turn; // signed
      gx += r * (Math.cos(yaw) - Math.cos(yaw + p.turn));
      gz += r * (Math.sin(yaw + p.turn) - Math.sin(yaw));
    }
    yaw += p.turn;
  }
  const [a, b] = free;
  const det = a.ux * b.uz - a.uz * b.ux;
  if (Math.abs(det) < 0.05) throw new Error(`Map ${def.id}: the free straights are parallel`);
  a.piece.length = (-gx * b.uz + gz * b.ux) / det;
  b.piece.length = (-gz * a.ux + gx * a.uz) / det;
  if (a.piece.length < MIN_FREE || b.piece.length < MIN_FREE) {
    throw new Error(`Map ${def.id}: free straights come out at ${a.piece.length.toFixed(0)} m and ${b.piece.length.toFixed(0)} m`);
  }
  return pieces;
}

/** Metres along the road at which each piece of the path begins, for whoever puts something beside a certain bend. */
export function legsOf(def: MapDef): number[] {
  const pieces = parsePath(def);
  const raw = pieces.reduce((sum, p) => sum + p.length, 0);
  // Easing takes a little off every bend; spread over the whole road that is a metre or two.
  const { length } = buildTrack(def);
  let done = 0;
  return pieces.map((p) => (((done += p.length) - p.length) / raw) * length);
}

/** Points along the raw path, `count` of them, evenly spaced; the last of an open road is its end. */
function walk(pieces: Piece[], count: number, open: boolean): [Float64Array, Float64Array] {
  const total = pieces.reduce((sum, p) => sum + p.length, 0);
  const steps = open ? count - 1 : count;
  const xs = new Float64Array(count);
  const zs = new Float64Array(count);
  let yaw = 0;
  let x = 0;
  let z = 0;
  let start = 0;
  let i = 0;
  for (const p of pieces) {
    const k = p.turn / p.length;
    const at = (s: number): [number, number] =>
      p.turn === 0
        ? [x + Math.sin(yaw) * s, z + Math.cos(yaw) * s]
        : [x + (Math.cos(yaw) - Math.cos(yaw + k * s)) / k, z + (Math.sin(yaw + k * s) - Math.sin(yaw)) / k];
    for (; i < count && (i * total) / steps < start + p.length; i++) [xs[i], zs[i]] = at((i * total) / steps - start);
    [x, z] = at(p.length);
    yaw += p.turn;
    start += p.length;
  }
  for (; i < count; i++) [xs[i], zs[i]] = [x, z];
  return [xs, zs];
}

/** `open`: the ends stay where they are, as if the line went on beyond them the way it came (`turn`) or stayed level. */
function blur(v: Float64Array, sigma: number, open: false | 'turn' | 'level'): Float64Array {
  const reach = Math.ceil(sigma * 3);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, j) => Math.exp(-((j - reach) ** 2) / (2 * sigma * sigma)));
  const sum = weights.reduce((a, b) => a + b);
  const n = v.length;
  const at = (i: number): number => {
    if (!open) return v[(i + n) % n];
    const end = clamp(i, 0, n - 1);
    return i === end || open === 'level' ? v[end] : 2 * v[end] - v[2 * end - i];
  };
  return v.map((_, i) => weights.reduce((acc, w, j) => acc + w * at(i + j - reach), 0) / sum);
}

/** A value at every one of `count` metres: straight lines between the knots, eased like the corners. */
function profile(knots: [number, number][], count: number, open: boolean): Float64Array {
  const pts = [...knots].sort((a, b) => a[0] - b[0]);
  const first = pts[0];
  const last = pts[pts.length - 1];
  pts.unshift(open ? [-1, first[1]] : [last[0] - 1, last[1]]);
  pts.push(open ? [2, last[1]] : [first[0] + 1, first[1]]);
  const raw = new Float64Array(count);
  for (let i = 0, j = 0; i < count; i++) {
    const at = i / (open ? count - 1 : count);
    while (pts[j + 1][0] <= at) j++;
    raw[i] = lerp(pts[j][1], pts[j + 1][1], (at - pts[j][0]) / (pts[j + 1][0] - pts[j][0]));
  }
  return blur(raw, EASE, open && 'level');
}

export function buildTrack(def: MapDef): Track {
  const open = def.open === true;
  const pieces = parsePath(def);
  const rawLength = pieces.reduce((sum, p) => sum + p.length, 0);
  const fine = Math.round(rawLength);
  const [rawX, rawZ] = walk(pieces, fine, open);
  const sx = blur(rawX, EASE, open && 'turn');
  const sz = blur(rawZ, EASE, open && 'turn');

  // Even spacing along the eased line. An open road has one gap fewer than it has points.
  const gaps = open ? fine - 1 : fine;
  const dist = new Float64Array(gaps + 1);
  for (let i = 0; i < gaps; i++) {
    const j = (i + 1) % fine;
    dist[i + 1] = dist[i] + Math.hypot(sx[j] - sx[i], sz[j] - sz[i]);
  }
  const length = dist[gaps];
  const steps = Math.round(length / STEP);
  const ds = length / steps;
  const n = open ? steps + 1 : steps;
  const t: Track = {
    n, ds, length, open, start: open ? LEAD : 0, span: open ? length - LEAD - RUNOUT : length, hw: new Float32Array(n),
    x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
    tx: new Float32Array(n), tz: new Float32Array(n), k: new Float32Array(n),
    pads: def.pads.map(([at, d]) => ({ s: at * length, d, hw: 2.6, hl: 4 })),
  };
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * ds;
    while (j + 1 < gaps && dist[j + 1] <= s) j++;
    const f = (s - dist[j]) / (dist[j + 1] - dist[j]);
    const next = (j + 1) % fine;
    t.x[i] = sx[j] + (sx[next] - sx[j]) * f;
    t.z[i] = sz[j] + (sz[next] - sz[j]) * f;
  }
  const height = profile(def.heights, fine, open);
  const width = profile(def.widths, fine, open);
  for (let i = 0; i < n; i++) {
    const a = sample(t, i - 1);
    const b = sample(t, i + 1);
    const dx = t.x[b] - t.x[a];
    const dz = t.z[b] - t.z[a];
    const len = Math.hypot(dx, dz);
    t.tx[i] = dx / len;
    t.tz[i] = dz / len;
    const at = (i * gaps) / steps;
    const j = Math.floor(at);
    const next = open ? Math.min(j + 1, gaps) : (j + 1) % fine;
    t.y[i] = lerp(height[j], height[next], at - j);
    t.hw[i] = lerp(width[j], width[next], at - j) / 2;
  }
  for (let i = 0; i < n; i++) {
    const a = sample(t, i - 1);
    const b = sample(t, i + 1);
    // Heading is atan2(tx, tz); its change is positive for a left turn.
    t.k[i] = (t.tx[b] * t.tz[a] - t.tz[b] * t.tx[a]) / ((open ? b - a : 2) * ds);
  }
  return t;
}

/**
 * Finds the road under (x, z), walking from sample `near`. The search is local on purpose: where the road crosses over
 * itself it stays on the level the car is driving on.
 */
export function locate(t: Track, x: number, z: number, near: number, out: Spot): void {
  let i = near;
  let best = (x - t.x[i]) ** 2 + (z - t.z[i]) ** 2;
  for (let dir = -1; dir <= 1; dir += 2) {
    for (let guard = 0; guard < 60; guard++) {
      const j = sample(t, i + dir);
      const q = (x - t.x[j]) ** 2 + (z - t.z[j]) ** 2;
      if (q >= best) break;
      best = q;
      i = j;
    }
  }
  const dx = x - t.x[i];
  const dz = z - t.z[i];
  // Metres past sample i, measured on this side of the bend.
  const d = -dx * t.tz[i] + dz * t.tx[i];
  const past = (dx * t.tx[i] + dz * t.tz[i]) / (1 + d * t.k[i]);
  const along = clamp(past, -t.ds, t.ds);
  const j = sample(t, along >= 0 ? i + 1 : i - 1);
  const f = Math.abs(along) / t.ds;
  out.i = i;
  out.d = d;
  out.s = metres(t, i * t.ds + along);
  out.over = t.open && j === i ? past : 0;
  out.y = t.y[i] + (t.y[j] - t.y[i]) * f;
  out.slope = ((t.y[j] - t.y[i]) / t.ds) * (along >= 0 ? 1 : -1);
}
