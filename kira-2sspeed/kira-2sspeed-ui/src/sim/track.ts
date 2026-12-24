import { clamp, lerp } from './math';

export type City = 'sg' | 'hn';

export interface MapDef {
  id: string;
  city: City;
  name: string;
  /** One line for the map picker. */
  note: string;
  level: 1 | 2 | 3 | 4 | 5;
  laps: number;
  /** Road width: [fraction of the lap, metres], eased in between. Eight vehicles stand abreast at 0. */
  widths: [at: number, width: number][];
  /**
   * The centre line: `120` a straight in metres, `L90@40` / `R90@40` an arc (degrees @ radius), and exactly two `*`,
   * straights whose lengths are solved so that the lap closes. The two `*` must not point the same way.
   */
  path: string;
  /** Height profile: [fraction of the lap, metres], straight slopes in between. */
  heights: [at: number, y: number][];
  /** Boost pads: [fraction of the lap, metres right of the centre line]. */
  pads: [at: number, side: number][];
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
  length: number;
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
  /** Metres along the lap, 0 ≤ s < length. */
  s: number;
  /** Metres right of the centre line. */
  d: number;
  /** Road height and slope (dy/ds) there. */
  y: number;
  slope: number;
}

const STEP = 2;
/** Corners and slopes are eased by a Gaussian this wide (metres), so neither steering nor the road ever jumps. */
const EASE = 7;
const MIN_FREE = 10;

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
  if (pieces.filter((p) => p.free).length !== 2) throw new Error(`Map ${def.id}: needs exactly two free straights`);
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

/** Points along the raw path, `count` of them, evenly spaced. */
function walk(pieces: Piece[], count: number): [Float64Array, Float64Array] {
  const total = pieces.reduce((sum, p) => sum + p.length, 0);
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
    for (; i < count && (i * total) / count < start + p.length; i++) [xs[i], zs[i]] = at((i * total) / count - start);
    [x, z] = at(p.length);
    yaw += p.turn;
    start += p.length;
  }
  return [xs, zs];
}

function blurLoop(v: Float64Array, sigma: number): Float64Array {
  const reach = Math.ceil(sigma * 3);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, j) => Math.exp(-((j - reach) ** 2) / (2 * sigma * sigma)));
  const sum = weights.reduce((a, b) => a + b);
  const n = v.length;
  return v.map((_, i) => weights.reduce((acc, w, j) => acc + w * v[(i + j - reach + n) % n], 0) / sum);
}

/** A value at every one of `count` metres: straight lines between the knots, eased like the corners. */
function profile(knots: [number, number][], count: number): Float64Array {
  const pts = [...knots].sort((a, b) => a[0] - b[0]);
  const first = pts[0];
  pts.unshift([pts[pts.length - 1][0] - 1, pts[pts.length - 1][1]]);
  pts.push([first[0] + 1, first[1]]);
  const raw = new Float64Array(count);
  for (let i = 0, j = 0; i < count; i++) {
    const at = i / count;
    while (pts[j + 1][0] <= at) j++;
    raw[i] = lerp(pts[j][1], pts[j + 1][1], (at - pts[j][0]) / (pts[j + 1][0] - pts[j][0]));
  }
  return blurLoop(raw, EASE);
}

export function buildTrack(def: MapDef): Track {
  const pieces = parsePath(def);
  const rawLength = pieces.reduce((sum, p) => sum + p.length, 0);
  const fine = Math.round(rawLength);
  const [rawX, rawZ] = walk(pieces, fine);
  const sx = blurLoop(rawX, EASE);
  const sz = blurLoop(rawZ, EASE);

  // Even spacing along the eased line.
  const dist = new Float64Array(fine + 1);
  for (let i = 0; i < fine; i++) {
    const j = (i + 1) % fine;
    dist[i + 1] = dist[i] + Math.hypot(sx[j] - sx[i], sz[j] - sz[i]);
  }
  const length = dist[fine];
  const n = Math.round(length / STEP);
  const ds = length / n;
  const t: Track = {
    n, ds, length, hw: new Float32Array(n),
    x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
    tx: new Float32Array(n), tz: new Float32Array(n), k: new Float32Array(n),
    pads: def.pads.map(([at, d]) => ({ s: at * length, d, hw: 2.6, hl: 4 })),
  };
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * ds;
    while (dist[j + 1] <= s) j++;
    const f = (s - dist[j]) / (dist[j + 1] - dist[j]);
    const next = (j + 1) % fine;
    t.x[i] = sx[j] + (sx[next] - sx[j]) * f;
    t.z[i] = sz[j] + (sz[next] - sz[j]) * f;
  }
  const height = profile(def.heights, fine);
  const width = profile(def.widths, fine);
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    const dx = t.x[b] - t.x[a];
    const dz = t.z[b] - t.z[a];
    const len = Math.hypot(dx, dz);
    t.tx[i] = dx / len;
    t.tz[i] = dz / len;
    const at = (i * fine) / n;
    const j = Math.floor(at);
    t.y[i] = lerp(height[j], height[(j + 1) % fine], at - j);
    t.hw[i] = lerp(width[j], width[(j + 1) % fine], at - j) / 2;
  }
  for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n;
    const b = (i + 1) % n;
    // Heading is atan2(tx, tz); its change is positive for a left turn.
    t.k[i] = (t.tx[b] * t.tz[a] - t.tz[b] * t.tx[a]) / (2 * ds);
  }
  return t;
}

/**
 * Finds the road under (x, z), walking from sample `near`. The search is local on purpose: where the road crosses over
 * itself it stays on the level the car is driving on.
 */
export function locate(t: Track, x: number, z: number, near: number, out: Spot): void {
  const { n } = t;
  let i = near;
  let best = (x - t.x[i]) ** 2 + (z - t.z[i]) ** 2;
  for (let dir = -1; dir <= 1; dir += 2) {
    for (let guard = 0; guard < 60; guard++) {
      const j = (i + dir + n) % n;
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
  const along = clamp((dx * t.tx[i] + dz * t.tz[i]) / (1 + d * t.k[i]), -t.ds, t.ds);
  const j = along >= 0 ? (i + 1) % n : (i - 1 + n) % n;
  const f = Math.abs(along) / t.ds;
  out.i = i;
  out.d = d;
  out.s = (i * t.ds + along + t.length) % t.length;
  out.y = t.y[i] + (t.y[j] - t.y[i]) * f;
  out.slope = ((t.y[j] - t.y[i]) / t.ds) * (along >= 0 ? 1 : -1);
}
