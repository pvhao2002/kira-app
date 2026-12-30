import { BufferAttribute, BufferGeometry } from 'three';
import type { StreetHead } from '../art/load';
import { clamp, lerp } from '../sim/math';
import { metres, sample, type MapDef, type Track } from '../sim/track';
import { linear } from './air';
import { FAR_FROM_CROSSING, PAINTED } from './materials';
import { BEHIND, footing, inLane, KERB, kindAt, LAND } from './pavement';
import { crossingsOf, paintOf } from './roadmarks';

/** What lies on the ground: road, kerbs, pavements, the land behind them, and water. */

export const WATER_Y = -1.05;
/** The land far away: just below the road, or below the water where there is some. */
const FAR = -0.07;
const FAR_LOW = -1.45;
/** Metres a bank beside a climbing road runs out for every metre it falls. */
const BANK = 2.2;
/** Among hills the ground beside the road ends in a little wall, so that nobody looks under it. */
const SKIRT = 1.1;
/** What the ground of a kind may be made of besides pavement and land: asphalt, like the side streets. */
const ASPHALT = 4;
/** Ground without a pavement: dust and stones beside the road, and what grows farther off. */
const DUSTY = 3.12;
const GROWN = 3.72;

const sideAt = (head: StreetHead, side: number, share: number): { kind: string; behind: StreetHead['behind'][string] } => {
  const kind = kindAt(head, side, share);
  return { kind, behind: head.behind[kind] };
};

/** How far from the middle of the road there is room until another part of the road is nearer. */
function roomAt(head: StreetHead, side: number, share: number): number {
  const list = head.room[side < 0 ? 0 : 1];
  const at = clamp(share, 0, 1) * (list.length - 1);
  const i = Math.min(Math.floor(at), list.length - 2);
  return lerp(list[i], list[i + 1], at - i);
}

/** Steps from one sample to the next. The last one of a loop leads back to its first. */
const stepsOf = (t: Track): number => (t.open ? t.n - 1 : t.n);

/** Road, kerb stones, pavements and the land behind them, one strip per piece, over exactly the samples of the track. */
export function roadStrips(track: Track, map: MapDef, head: StreetHead, count: number): BufferGeometry[] {
  const { ds } = track;
  const crossings = crossingsOf(track, map);
  const steps = stepsOf(track);
  const floor = head.water === 'all' ? WATER_Y - 1.2 : head.water ? FAR_LOW - 0.15 : FAR - 0.05;
  const out: BufferGeometry[] = [];
  for (let c = 0; c < count; c++) {
    const from = Math.round((c * steps) / count);
    const to = Math.round(((c + 1) * steps) / count);
    const rows = to - from + 1;
    // For each side: distance, height, kind. The middle is shared.
    const P: number[] = [];
    const N: number[] = [];
    const R: number[] = [];
    const W: number[] = [];
    let cols = 0;
    for (let r = 0; r < rows; r++) {
      const j = from + r;
      const i = sample(track, j);
      const hw = track.hw[i];
      const y0 = track.y[i];
      const s = j * ds;
      const bend = Math.max(Math.abs(track.k[i]), Math.abs(track.k[sample(track, i + 3)]), Math.abs(track.k[sample(track, i - 3)]));
      const cross = crossings.reduce((near, q) => Math.min(near, Math.abs(q - s), track.open ? Infinity : track.length - Math.abs(q - s)), FAR_FROM_CROSSING);
      const paint = paintOf(map, metres(track, s) / track.length);
      const lines = PAINTED[paint] + Math.min(cross, FAR_FROM_CROSSING);
      const push = (d: number, y: number, kind: number, up: number, out_: number, z: number): void => {
        const side = Math.sign(d);
        P.push(track.x[i] - track.tz[i] * d, y0 + y, track.z[i] + track.tx[i] * d);
        N.push(-track.tz[i] * side * out_, up, track.tx[i] * side * out_, 0);
        R.push(s, d, hw, kind);
        W.push(track.tx[i], track.tz[i], z, lines);
      };
      const edge = hw + KERB;
      const end = hw + head.pave + BEHIND;
      /** Distance, height over the road, what it is, how far it looks up and out, whether it is asphalt: 1 in a side street, 2 behind the pavement. */
      const strip = (side: number): [number, number, number, number, number, number][] => {
        const { behind: b } = sideAt(head, side, Math.min(i / steps, 0.99999));
        const lane = inLane(head, side, metres(track, s)) ? 1 : 0;
        const top = footing(head, side, metres(track, s));
        // On the inside of a bend the land may not reach past its own centre.
        const most = Math.max(end, Math.min(roomAt(head, side, i / steps), track.k[i] * side < 0 ? 0.92 / Math.abs(track.k[i]) : Infinity));
        const stone = b.verge && paint === 'bare' ? DUSTY : 1;
        const rows_: [number, number, number, number, number, number][] = [
          [edge, 0, 0, 1, 0, bend], [edge, 0, stone, 0, -1, lane], [edge, top, stone, 0, -1, lane], [edge, top, stone, 1, 0, lane], [edge + 0.22, top, stone, 1, 0, lane],
          [edge + 0.22, top, b.verge ? DUSTY : 2, 1, 0, lane], [end, top, b.verge ? GROWN : 2, 1, 0, lane],
        ];
        if (head.hills) {
          rows_.push([end, top, 1, 0, 1, 0], [end, -SKIRT, 1, 0, 1, 0]);
          return rows_;
        }
        let d = end;
        let y = LAND;
        const stretch = (long: number, what: number, down = 0): void => {
          const street = lane || (what === ASPHALT ? 2 : 0);
          const kind = what === ASPHALT ? 3 : what;
          rows_.push([d, d === end ? top : y, kind, 1, 0, street]);
          const next = Math.min(d + long, most);
          y -= long > 0 ? (down * (next - d)) / long : 0;
          d = next;
          rows_.push([d, y, kind, 1, 0, street]);
        };
        if (b.wet) {
          stretch(b.shore && y0 < 1.5 ? b.shore : 0, 3, 1.75);
          for (let n = 0; n < 3; n++) stretch(0, 3);
        } else {
          // A road that climbs leaves the land below, unless houses stand there.
          const climb = b.slope ? Math.max(0, y0) : 0;
          stretch(climb * BANK, Math.min(3.9, b.land[0][1] === ASPHALT ? 3.9 : Math.max(3, b.land[0][1])), climb);
          for (let n = 0; n < 3; n++) stretch(b.land[n]?.[0] ?? 0, b.land[n]?.[1] ?? 3);
        }
        rows_.push([d, y, 1, 0, 1, 0], [d, Math.min(y, floor - y0), 1, 0, 1, 0]);
        return rows_;
      };
      const left = strip(-1);
      const right = strip(1);
      for (const [d, y, k, up, o, z] of left.reverse()) push(-d, y, k, up, o, z);
      push(-hw * 0.5, 0, 0, 1, 0, bend);
      push(0.0001, 0, 0, 1, 0, bend);
      push(hw * 0.5, 0, 0, 1, 0, bend);
      for (const [d, y, k, up, o, z] of right) push(d, y, k, up, o, z);
      if (r === 0) cols = P.length / 3;
    }
    const index: number[] = [];
    for (let r = 0; r + 1 < rows; r++) {
      for (let k = 0; k + 1 < cols; k++) {
        const q = r * cols + k;
        // Neighbours on the same spot only change what the ground is made of.
        const same = (u: number): boolean => Math.hypot(P[u * 3] - P[u * 3 + 3], P[u * 3 + 1] - P[u * 3 + 4], P[u * 3 + 2] - P[u * 3 + 5]) < 1e-4;
        if (same(q) && same(q + cols)) continue;
        index.push(q, q + 1, q + cols, q + 1, q + cols + 1, q + cols);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 4));
    g.setAttribute('road', new BufferAttribute(new Float32Array(R), 4));
    g.setAttribute('way', new BufferAttribute(new Float32Array(W), 4));
    g.setIndex(index);
    g.computeBoundingSphere();
    out.push(g);
  }
  return out;
}

/** A level square that reaches at least `beyond` metres past every bend of the road. */
function flat(track: Track, beyond: number, y: number): BufferGeometry {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < track.n; i++) {
    x0 = Math.min(x0, track.x[i]);
    x1 = Math.max(x1, track.x[i]);
    z0 = Math.min(z0, track.z[i]);
    z1 = Math.max(z1, track.z[i]);
  }
  const [x, z, half] = [(x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + beyond];
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([x - half, y, z - half, x + half, y, z - half, x + half, y, z + half, x - half, y, z + half]), 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  g.computeBoundingSphere();
  return g;
}

/** Everything the houses hide: one plane, drawn as land. */
export function farLand(track: Track, head: StreetHead): BufferGeometry {
  const g = flat(track, 900, head.water ? FAR_LOW : FAR);
  // Bare where houses hide it, grown where one sees far.
  const kind = Object.values(head.behind).some((b) => b.slope) ? 3.8 : 3;
  const p = g.getAttribute('position');
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0]), 4));
  // Far beside every road, in true metres, so that its pattern has the right size.
  g.setAttribute('road', new BufferAttribute(new Float32Array([0, 1, 2, 3].flatMap((i) => [p.getX(i) - p.getX(0), 1000 + p.getZ(i) - p.getZ(0), 10, kind])), 4));
  g.setAttribute('way', new BufferAttribute(new Float32Array([0, 1, 0, 50, 0, 1, 0, 50, 0, 1, 0, 50, 0, 1, 0, 50]), 4));
  return g;
}

/** Level sheets of water, wherever they lie. */
function pools(all: number[][], toneOf: (colour: number) => number[]): BufferGeometry {
  const P: number[] = [];
  const T: number[] = [];
  const index: number[] = [];
  for (const [x, y, z, turn, long, wide, tone] of all) {
    const n = P.length / 3;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      P.push(x + a * wide * c + b * long * s, y, z - a * wide * s + b * long * c);
      T.push(...toneOf(tone));
    }
    index.push(n, n + 2, n + 1, n, n + 3, n + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('tone', new BufferAttribute(new Float32Array(T), 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** Lakes and rivers: everything below the street, or what lies along its wet sides. */
export function waters(track: Track, head: StreetHead): BufferGeometry | null {
  const toneOf = (colour: number): number[] => linear(colour).toArray();
  if (head.pools?.length) return pools(head.pools, toneOf);
  if (!head.water) return null;
  if (head.water === 'all') {
    const g = flat(track, 1500, WATER_Y);
    const tone = toneOf(Object.values(head.behind).find((b) => b.wet)!.tone);
    g.setAttribute('tone', new BufferAttribute(new Float32Array([...tone, ...tone, ...tone, ...tone]), 3));
    return g;
  }
  const P: number[] = [];
  const T: number[] = [];
  const index: number[] = [];
  const steps = stepsOf(track);
  for (const side of [-1, 1]) {
    let last = '';
    for (let j = 0; j <= steps; j += 2) {
      const i = sample(track, j);
      const { kind, behind: b } = sideAt(head, side, Math.min(j / steps, 0.99999));
      if (!b.wet) {
        last = '';
        continue;
      }
      const near = track.hw[i] + head.pave + 0.3;
      const most = track.k[i] * side < 0 ? 0.92 / Math.abs(track.k[i]) : Infinity;
      const far = Math.max(near, Math.min(near + b.land[0][0], roomAt(head, side, j / steps), most));
      const n = P.length / 3;
      for (const d of [near * side, far * side]) {
        P.push(track.x[i] - track.tz[i] * d, WATER_Y, track.z[i] + track.tx[i] * d);
        T.push(...toneOf(b.tone));
      }
      if (last === kind) index.push(...(side > 0 ? [n - 2, n - 1, n, n - 1, n + 1, n] : [n - 2, n, n - 1, n - 1, n, n + 1]));
      last = kind;
    }
  }
  if (!index.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('tone', new BufferAttribute(new Float32Array(T), 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
