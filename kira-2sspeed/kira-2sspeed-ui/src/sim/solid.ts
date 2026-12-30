import type { StreetHead } from '../art/load';
import type { Raw } from '../art/unpack';

/** Half as wide as somebody who squeezes past. */
export const BODY = 0.27;
/** What stands between these heights is in the way: neither kerbs and mats nor awnings and branches. */
const [LOW, HIGH] = [0.3, 1.7];
const CELL = 0.125;
/** Metres of the squares things are looked up by. */
const SQUARE = 16;
/** People climb over nothing but the barriers of a race, and those are gone when there is none. */
export const BARRIER = -1;

/** Seen from above: where the middle of somebody can not be. */
interface Shape {
  x: number;
  z: number;
  across: number;
  cells: Uint8Array;
  /** Metres from 0 to the farthest corner. */
  reach: number;
}

/** Cuts a triangle down to what lies between two heights; corners as x, y, z in a row. */
function slice(points: number[], height: number, below: boolean): number[] {
  const out: number[] = [];
  const n = points.length / 3;
  const inside = (i: number): boolean => (below ? points[i * 3 + 1] <= height : points[i * 3 + 1] >= height);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (inside(i)) out.push(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
    if (inside(i) === inside(j)) continue;
    const q = (height - points[i * 3 + 1]) / (points[j * 3 + 1] - points[i * 3 + 1]);
    for (let c = 0; c < 3; c++) out.push(points[i * 3 + c] + (points[j * 3 + c] - points[i * 3 + c]) * q);
  }
  return out;
}

/** `lift`: how much higher than the ground the mesh stands; `k`: its size. */
function shapeOf(m: Raw, k: number, lift: number): Shape | null {
  const [low, high] = [(LOW - lift) / k, (HIGH - lift) / k];
  const spots: number[] = [];
  const p = m.position;
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let t = 0; t < m.index.length; t += 3) {
    let corners: number[] = [];
    let [bottom, top] = [Infinity, -Infinity];
    for (let c = 0; c < 3; c++) {
      const v = m.index[t + c] * 3;
      corners.push(p[v], p[v + 1], p[v + 2]);
      bottom = Math.min(bottom, p[v + 1]);
      top = Math.max(top, p[v + 1]);
    }
    if (bottom > high || top < low) continue;
    if (bottom < low) corners = slice(corners, low, false);
    if (top > high) corners = slice(corners, high, true);
    for (let c = 6; c < corners.length; c += 3) {
      const [ax, az, bx, bz, cx, cz] = [corners[0], corners[2], corners[c - 3], corners[c - 1], corners[c], corners[c + 2]].map((v) => v * k);
      const steps = Math.min(400, Math.max(1, Math.ceil(Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - bx, cz - bz), Math.hypot(ax - cx, az - cz)) / (CELL * 1.4))));
      for (let i = 0; i <= steps; i++) {
        for (let j = 0; j <= steps - i; j++) {
          const [u, v] = [i / steps, j / steps];
          const [x, z] = [ax + (bx - ax) * u + (cx - ax) * v, az + (bz - az) * u + (cz - az) * v];
          spots.push(x, z);
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          z0 = Math.min(z0, z);
          z1 = Math.max(z1, z);
        }
      }
    }
  }
  if (!spots.length) return null;
  const pad = BODY + CELL;
  [x0, x1, z0, z1] = [x0 - pad, x1 + pad, z0 - pad, z1 + pad];
  const across = Math.ceil((x1 - x0) / CELL);
  const cells = new Uint8Array(across * Math.ceil((z1 - z0) / CELL));
  // Where the spots are first, so that a wall is not widened a hundred times over.
  const taken = new Set<number>();
  for (let i = 0; i < spots.length; i += 2) taken.add(Math.floor((spots[i + 1] - z0) / CELL) * across + Math.floor((spots[i] - x0) / CELL));
  const wide = Math.round(BODY / CELL);
  for (const at of taken) {
    for (let dz = -wide; dz <= wide; dz++) {
      for (let dx = -wide; dx <= wide; dx++) if (dx * dx + dz * dz <= (wide + 0.4) ** 2) cells[at + dz * across + dx] = 1;
    }
  }
  return { x: x0, z: z0, across, cells, reach: Math.hypot(Math.max(-x0, x1), Math.max(-z0, z1)) };
}

/** One thing on the ground, or a fence that runs from (x, z) to (cos, sin) further on. */
interface Thing {
  shape: Shape | null;
  x: number;
  z: number;
  cos: number;
  sin: number;
}

/** Everything somebody on foot walks into: houses, trunks, furniture, fences. Told from the very meshes one sees. */
export class Solid {
  private readonly things: Thing[] = [];
  private readonly squares = new Map<number, number[]>();
  private readonly shapes = new Map<string, Shape | null>();

  /** `kit`: meshes that all streets share. `skip`: furniture that is not there. */
  constructor(head: StreetHead, meshes: ReadonlyMap<string, Raw>, kit: ReadonlyMap<string, Raw>, skip: (kind: string) => boolean = () => false) {
    for (const [kind, x, , z, turn] of head.fronts) this.put(meshes.get(`front${kind}`), x, z, turn, 1, 0);
    for (const [kind, x, , z, turn, k] of head.props) {
      const name = head.kinds[kind];
      if (!skip(name)) this.put(kit.get(`prop:${name}`) ?? meshes.get(`prop:${name}`), x, z, turn, k, 0);
    }
    for (const [kind, v, x, , z, turn, k, , , back] of head.trees) if (!back) this.put(kit.get(`wood:${kind}${v}.near`), x, z, turn, k, 0);
    for (const [name, x, , z, turn] of head.free) this.put(meshes.get(`prop:${name}`), x, z, turn, 1, 0);
    for (const [who, x, , z, turn, long] of head.cards) {
      if (who >= 0 || who === BARRIER) continue;
      this.add({ shape: null, x, z, cos: -long * Math.cos(turn), sin: long * Math.sin(turn) }, long + BODY);
    }
  }

  private put(m: Raw | undefined, x: number, z: number, turn: number, k: number, lift: number): void {
    if (!m) return;
    const size = Math.round(k * 20) / 20;
    const key = `${m.name}|${size}`;
    let shape = this.shapes.get(key);
    if (shape === undefined) this.shapes.set(key, (shape = shapeOf(m, size, lift)));
    if (shape) this.add({ shape, x, z, cos: Math.cos(turn), sin: Math.sin(turn) }, shape.reach);
  }

  private add(thing: Thing, reach: number): void {
    const n = this.things.push(thing) - 1;
    const at = (v: number): number => Math.floor(v / SQUARE);
    for (let i = at(thing.x - reach); i <= at(thing.x + reach); i++) {
      for (let j = at(thing.z - reach); j <= at(thing.z + reach); j++) {
        const key = i * 100_003 + j;
        const list = this.squares.get(key);
        if (list) list.push(n);
        else this.squares.set(key, [n]);
      }
    }
  }

  /** Whether there is no room for somebody at (x, z). */
  blocks(x: number, z: number): boolean {
    const list = this.squares.get(Math.floor(x / SQUARE) * 100_003 + Math.floor(z / SQUARE));
    if (!list) return false;
    for (const n of list) {
      const { shape, x: ox, z: oz, cos, sin } = this.things[n];
      const [dx, dz] = [x - ox, z - oz];
      if (shape) {
        const col = Math.floor((dx * cos - dz * sin - shape.x) / CELL);
        const row = Math.floor((dx * sin + dz * cos - shape.z) / CELL);
        if (col >= 0 && row >= 0 && col < shape.across && shape.cells[row * shape.across + col]) return true;
      } else {
        const share = Math.max(0, Math.min(1, (dx * cos + dz * sin) / (cos * cos + sin * sin)));
        if ((dx - cos * share) ** 2 + (dz - sin * share) ** 2 < BODY * BODY) return true;
      }
    }
    return false;
  }
}
