import { BoxGeometry, type BufferGeometry, CylinderGeometry, DoubleSide, Euler, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { StreetHead } from '../art/load';
import type { Raw } from '../art/unpack';
import { clamp, rng } from '../sim/math';
import { sample, type MapDef, type Track } from '../sim/track';
import { canvasTexture, FONT } from './textures';

/** Something for Tết beside or over the road, close by and from some way off. */
export interface Festive {
  near: Raw;
  far: Raw;
  x: number;
  y: number;
  z: number;
  turn: number;
  size: number;
  s: number;
  pot: boolean;
}

/** As in `street.ts`: this colour shines at night. */
const GLOWING = 128;
const UP = new Vector3(0, 1, 0);

/** Puts coloured meshes together the way the street wants them: five bytes a corner, red, green, blue, kind, occlusion. */
class Clay {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly d: number[] = [];
  private readonly index: number[] = [];

  add(g: BufferGeometry, m: Matrix4, color: number, kind = 0, shade = 255): this {
    const [at, normal] = [g.getAttribute('position'), g.getAttribute('normal')];
    const first = this.p.length / 3;
    const v = new Vector3();
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i).applyMatrix4(m);
      this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(normal, i).transformDirection(m);
      this.n.push(Math.round(v.x * 127), Math.round(v.y * 127), Math.round(v.z * 127), 0);
      this.d.push((color >> 16) & 255, (color >> 8) & 255, color & 255, kind, shade);
    }
    for (const i of g.getIndex()!.array) this.index.push(first + i);
    return this;
  }

  /** A stick from one point to another. */
  stick(a: Vector3, b: Vector3, r0: number, r1: number, color: number, sides = 5): this {
    const way = b.clone().sub(a);
    const m = new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(UP, way.clone().normalize()), new Vector3(1, 1, 1));
    return this.add(new CylinderGeometry(r1, r0, way.length(), sides, 1, true), m, color);
  }

  /** A petal or a leaf, seen from both sides. */
  leaf(at: Vector3, size: number, turn: Euler, color: number, shade: number): this {
    const q = new Quaternion().setFromEuler(turn);
    const one = new Vector3(1, 1, 1);
    this.add(new PlaneGeometry(size, size), new Matrix4().compose(at, q, one), color, 0, shade);
    q.multiply(new Quaternion().setFromAxisAngle(UP, Math.PI));
    return this.add(new PlaneGeometry(size, size), new Matrix4().compose(at, q, one), color, 0, shade);
  }

  done(name: string): Raw {
    const position = new Float32Array(this.p);
    const lo: Raw['lo'] = [Infinity, Infinity, Infinity];
    const hi: Raw['hi'] = [-Infinity, -Infinity, -Infinity];
    position.forEach((v, i) => {
      lo[i % 3] = Math.min(lo[i % 3], v);
      hi[i % 3] = Math.max(hi[i % 3], v);
    });
    return { name, nv: position.length / 3, cols: 5, position, normal: new Int8Array(this.n), data: new Uint8Array(this.d), uv: null, index: new Uint16Array(this.index), lo, hi };
  }
}

const at = (x: number, y: number, z: number, k = 1, ky = k): Matrix4 => new Matrix4().makeScale(k, ky, k).setPosition(x, y, z);

type Plant = 'mai' | 'dao' | 'quat';
const FLOWERS: Record<Plant, number[]> = { mai: [0xffd21f, 0xffbe0a, 0xffe45c], dao: [0xff7fa8, 0xf4568c, 0xffa9c4], quat: [0xff8a12, 0xff9d1f] };

/** An apricot in yellow, a peach in pink or a kumquat full of fruit, in a pot. About two metres high. */
function plant(kind: Plant, seed: number, near: boolean): Raw {
  const random = rng(seed);
  const c = new Clay();
  const sides = near ? 10 : 6;
  c.add(new CylinderGeometry(0.42, 0.3, 0.5, sides, 1, true), at(0, 0.25, 0), 0xb4281e);
  c.add(new CylinderGeometry(0.46, 0.46, 0.09, sides, 1), at(0, 0.5, 0), 0xe2a83a);
  c.add(new CylinderGeometry(0.4, 0.4, 0.02, sides, 1), at(0, 0.55, 0), 0x4a3524);
  const flowers = FLOWERS[kind];
  const any = (reach: number): number => (random() - 0.5) * 2 * reach;
  const turn = (): Euler => new Euler(any(1.5), any(3.1), any(1.5));
  if (kind === 'quat') {
    // A cone of leaves with the fruit on it.
    const [h, r] = [1.5, 0.62];
    c.add(new CylinderGeometry(0.05, r, h, near ? 9 : 6, 1), at(0, 0.62 + h / 2, 0), 0x2f7d32, 0, 215);
    const skin = (n: number, draw: (p: Vector3) => void): void => {
      for (let i = 0; i < n; i++) {
        const up = random() ** 1.5;
        const a = random() * 6.283;
        const out = r * (1 - up * 0.92) + 0.03;
        draw(new Vector3(Math.cos(a) * out, 0.68 + up * h, Math.sin(a) * out));
      }
    };
    skin(near ? 46 : 12, (p) => c.leaf(p, near ? 0.17 : 0.3, turn(), random() < 0.5 ? 0x3c9440 : 0x276d2b, 235));
    skin(near ? 30 : 14, (p) => c.add(new SphereGeometry(near ? 0.065 : 0.1, near ? 5 : 4, near ? 4 : 2), at(p.x * 1.05, p.y, p.z * 1.05), flowers[Math.floor(random() * 2)]));
    return c.done(kind);
  }
  const wood = kind === 'mai' ? 0x6b4a34 : 0x5a4038;
  const knee = new Vector3(any(0.16), 1.05, any(0.16));
  c.stick(new Vector3(0, 0.5, 0), knee, 0.075, 0.055, wood, near ? 6 : 4);
  const tips: [Vector3, Vector3][] = [];
  const branches = near ? 9 : 5;
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * 6.283 + any(0.3);
    const out = 0.55 + random() * 0.45;
    const tip = new Vector3(knee.x + Math.cos(a) * out, 1.45 + random() * 0.95, knee.z + Math.sin(a) * out);
    c.stick(knee, tip, 0.032, 0.012, wood, near ? 4 : 3);
    tips.push([knee, tip]);
  }
  const p = new Vector3();
  for (let i = 0; i < (near ? 105 : 26); i++) {
    const [a, b] = tips[i % branches];
    const along = 0.35 + random() * 0.72;
    p.lerpVectors(a, b, along).add(new Vector3(any(0.2), any(0.17), any(0.2)));
    const green = near && i % 9 === 0;
    c.leaf(p, green ? 0.1 : near ? 0.12 + random() * 0.07 : 0.3, turn(), green ? 0x7db64a : flowers[Math.floor(random() * flowers.length)], 255);
  }
  return c.done(kind);
}

const HIGH = 6.6;

/** Lanterns on a wire between two bamboo poles, `wide` metres apart. */
function lanterns(wide: number, near: boolean): Raw {
  const c = new Clay();
  const count = Math.max(5, Math.round(wide / 2.6));
  const hang = (u: number): number => HIGH - 0.95 * (1 - (2 * u - 1) ** 2);
  const point = (u: number): Vector3 => new Vector3((u - 0.5) * wide, hang(u), 0);
  for (const side of [-1, 1]) {
    c.stick(new Vector3((side * wide) / 2, 0, 0), new Vector3((side * wide) / 2, HIGH + 0.5, 0), 0.075, 0.045, 0xb99a4e, near ? 6 : 4);
    c.leaf(new Vector3((side * wide) / 2, HIGH + 0.35, 0.02), 0.5, new Euler(0, 0, 0.785), 0xd8261c, 255);
  }
  const spans = near ? 12 : 6;
  for (let i = 0; i < spans; i++) c.stick(point(i / spans), point((i + 1) / spans), near ? 0.018 : 0.03, near ? 0.018 : 0.03, 0x2a2a2a, 3);
  for (let i = 0; i < count; i++) {
    const { x, y } = point((i + 0.5) / count);
    const color = i % 2 ? 0xffc21a : 0xe5251b;
    c.add(new SphereGeometry(0.4, near ? 9 : 5, near ? 6 : 3), at(x, y - 0.5, 0, 1, 0.86), color, GLOWING);
    if (!near) continue;
    c.add(new CylinderGeometry(0.15, 0.15, 0.08, 6), at(x, y - 0.14, 0), 0xe2a83a);
    c.add(new CylinderGeometry(0.13, 0.13, 0.07, 6), at(x, y - 0.86, 0), 0xe2a83a);
    c.add(new BoxGeometry(0.07, 0.34, 0.07), at(x, y - 1.05, 0), 0xd8261c);
  }
  return c.done('lanterns');
}

/** Metres free around a pot, and from the edge of the road. */
const [ROOM, ASIDE] = [1.35, 1.05];
/** Metres from one to the next: pots, strings of lanterns, in a city and on a long way. */
const EVERY = { city: [15, 80], long: [34, 230] } as const;

/** What stands where, the same on every machine. Peaches bloom in the north, apricots in the south, kumquats everywhere. */
export function festive(t: Track, head: Pick<StreetHead, 'props' | 'trees' | 'cards' | 'lanes'>, map: MapDef): Festive[] {
  const north = map.city === 'hn' || map.id === 'ha-giang';
  const random = rng(41);
  const kinds: Plant[] = north ? ['dao', 'quat', 'dao'] : ['mai', 'mai', 'quat'];
  const plants = kinds.map((kind, i) => ({ near: plant(kind, 11 + i, true), far: plant(kind, 11 + i, false) }));
  const strings = new Map<number, { near: Raw; far: Raw }>();
  const taken = [
    ...head.props.map((p) => [p[1], p[3]]), ...head.trees.filter((o) => o[9] !== 1).map((o) => [o[2], o[4]]), ...head.cards.filter((c) => c[0] >= 0).map((c) => [c[1], c[3]]),
  ];
  const spot = (s: number, d: number) => {
    const i = sample(t, Math.round(s / t.ds));
    return { x: t.x[i] - t.tz[i] * d, y: t.y[i], z: t.z[i] + t.tx[i] * d, turn: Math.atan2(t.tx[i], t.tz[i]) };
  };
  /** Not on another part of the road, or in a side street. */
  const beside = (s: number, d: number): boolean => {
    if (head.lanes.some(([side, from, to]) => side === Math.sign(d) && s > from - 2 && s < to + 2)) return false;
    const { x, y, z } = spot(s, d);
    for (let i = 0; i < t.n; i++) if (Math.abs(t.y[i] - y) < 5 && (t.x[i] - x) ** 2 + (t.z[i] - z) ** 2 < (t.hw[i] + 0.4) ** 2) return false;
    return true;
  };
  const free = (s: number, d: number): boolean => {
    const { x, z } = spot(s, d);
    return beside(s, d) && !taken.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < ROOM ** 2);
  };
  const edge = (s: number): number => t.hw[sample(t, Math.round(s / t.ds))] + ASIDE;
  const [pots, wires] = EVERY[map.city === 'long' ? 'long' : 'city'];
  const all: Festive[] = [];
  const last = t.length - 12;
  let n = 0;
  for (let s = 12; s < last; s += pots) {
    const side = n % 2 ? 1 : -1;
    // A little further on, or behind the people, when somebody stands there.
    for (let k = 0; k < 9; k++) {
      const here = s + (k % 3) * 2.5;
      const d = side * (edge(here) + Math.floor(k / 3) * 1.1);
      if (here > last || !free(here, d)) continue;
      all.push({ ...plants[Math.floor(n / 2) % plants.length], ...spot(here, d), turn: random() * 6.283, size: 0.95 + random() * 0.35, s: here, pot: true });
      break;
    }
    n++;
  }
  for (let s = t.start + 48; s < last; s += wires) {
    // Where there is no room for the poles, a little further on.
    let d = 0;
    for (const from = s; s < from + wires * 0.6; s += 4) if (beside(s, edge(s) - 0.35) && beside(s, 0.35 - edge(s))) {
      d = edge(s) - 0.35;
      break;
    }
    if (!d) continue;
    const wide = Math.round(d * 2);
    if (!strings.has(wide)) strings.set(wide, { near: lanterns(wide, true), far: lanterns(wide, false) });
    const here = spot(s, 0);
    all.push({ ...strings.get(wide)!, ...here, size: 1, s, pot: false });
  }
  return all;
}

/** A red cloth over the road with the wish of the days, some way after the start. */
export function wish(t: Track): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const i = sample(t, Math.round((t.start + 26) / t.ds));
  const wide = clamp(t.hw[i] * 1.5, 9, 18);
  const map = canvasTexture(1024, 128, (g) => {
    const red = g.createLinearGradient(0, 0, 0, 128);
    red.addColorStop(0, '#d9231a');
    red.addColorStop(1, '#a81410');
    g.fillStyle = red;
    g.fillRect(0, 0, 1024, 128);
    g.strokeStyle = '#ffcf3f';
    g.lineWidth = 6;
    g.strokeRect(10, 10, 1004, 108);
    g.fillStyle = '#ffd84d';
    g.font = `800 84px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('CHÚC MỪNG NĂM MỚI', 512, 70);
  });
  const mesh = new Mesh(new PlaneGeometry(wide, wide / 8), new MeshBasicMaterial({ map, side: DoubleSide }));
  mesh.position.set(t.x[i], t.y[i] + 6.1, t.z[i]);
  // Towards those who come.
  mesh.rotation.y = Math.atan2(t.tx[i], t.tz[i]) + Math.PI;
  return mesh;
}
