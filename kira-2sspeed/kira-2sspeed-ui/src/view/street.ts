import { BufferAttribute, BufferGeometry, Group, Mesh, Vector4, type Material, type Texture, type Vector2, type Vector3 as V3 } from 'three';
import type { StreetArt } from '../art/load';
import type { Raw } from '../art/unpack';
import { clamp, lerp, rng } from '../sim/math';
import { metres, sample, type MapDef, type Track } from '../sim/track';
import { air, linear, texture, type Air } from './air';
import { crowdMaterial, gather, onlookers } from './crowd';
import { cutouts, FAR_FROM_CROSSING, ground, heaven, houses, PAINTED, roadmarks, solids, water } from './materials';
import { crossingsOf, layMarks, paintOf, roadMarks, underfoot } from './roadmarks';

/** Metres of road per piece of the world. Pieces far away are not drawn. */
const PIECE = 60;
/** Road marks and people are drawn for so many pieces at once, marks only as far as they can be told apart. */
const TOGETHER = 4;
const MARKS_SEEN = 190;
const PEOPLE_SEEN = 330;
/** Trees and intricate furniture closer than this are shown in full, by detail. */
const NEAR = [0, 45, 80];
const TINTED = 255;
/** Metres a crowd barrier is high. */
const FENCE = 1.12;
const GLOWING = 128;
const WATER_Y = -1.05;

export interface Street {
  group: Group;
  air: Air;
  night: boolean;
  /** Metres from the middle of the road to the houses at sample i. */
  wall(i: number): number;
  /** `far`: how much of the usual view is shown, 1 for all of it. */
  update(time: number, eye: V3, far: number): void;
  dispose(): void;
}

/** Vertices of one material in one piece of the world. */
class Batch {
  private n = 0;
  private count = 0;
  private readonly jobs: { mesh: Raw; fill: (b: Batch, first: number) => void }[] = [];
  position!: Float32Array;
  normal!: Int8Array;
  uv: Float32Array | null = null;
  light!: Uint8Array;
  paint!: Uint8Array;

  constructor(private readonly paintSize: 3 | 4, private readonly mapped: boolean) {}

  add(mesh: Raw, fill: (b: Batch, first: number) => void): void {
    this.jobs.push({ mesh, fill });
    this.n += mesh.nv;
    this.count += mesh.index.length;
  }

  /** Copies positions and normals of `m`, turned by a about y, scaled, tilted forwards by rise and moved. */
  put(m: Raw, first: number, x: number, y: number, z: number, a: number, k: number, rise = 0): void {
    const { position: P, normal: N } = this;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const tilt = Math.sin(rise);
    for (let i = 0; i < m.nv; i++) {
      const px = m.position[i * 3] * k;
      const pz = m.position[i * 3 + 2] * k;
      const o = first + i;
      P[o * 3] = x + px * c + pz * s;
      P[o * 3 + 1] = y + m.position[i * 3 + 1] * k - px * tilt;
      P[o * 3 + 2] = z - px * s + pz * c;
      const nx = m.normal![i * 4];
      const nz = m.normal![i * 4 + 2];
      N[o * 4] = nx * c + nz * s;
      N[o * 4 + 1] = m.normal![i * 4 + 1];
      N[o * 4 + 2] = -nx * s + nz * c;
    }
  }

  build(): BufferGeometry | null {
    const { n, count } = this;
    if (n === 0) return null;
    this.position = new Float32Array(n * 3);
    this.normal = new Int8Array(n * 4);
    this.light = new Uint8Array(n * 4);
    this.paint = new Uint8Array(n * this.paintSize);
    if (this.mapped) this.uv = new Float32Array(n * 2);
    const index = n > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    let v = 0;
    let t = 0;
    for (const { mesh, fill } of this.jobs) {
      fill(this, v);
      if (this.uv && mesh.uv) this.uv.set(mesh.uv, v * 2);
      for (const i of mesh.index) index[t++] = i + v;
      v += mesh.nv;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.position, 3));
    g.setAttribute('normal', new BufferAttribute(this.normal, 4, true));
    g.setAttribute('light', new BufferAttribute(this.light, 4, true));
    g.setAttribute(this.paintSize === 3 ? 'tint' : 'paint', new BufferAttribute(this.paint, this.paintSize, true));
    if (this.uv) g.setAttribute('uv', new BufferAttribute(this.uv, 2));
    g.setIndex(new BufferAttribute(index, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** A flat picture standing upright: its foot in the middle at 0, facing +z, one metre each way. */
const CARD: Raw = {
  name: 'card', nv: 4, cols: 0, data: null, lo: [-0.5, 0, 0], hi: [0.5, 1, 0],
  position: new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]),
  normal: new Int8Array([0, 60, 112, 0, 0, 60, 112, 0, 0, 60, 112, 0, 0, 60, 112, 0]), uv: null, index: new Uint16Array([0, 1, 2, 0, 2, 3]),
};

interface Piece {
  /** Middle, metres along the road. */
  at: number;
  near: Mesh[];
  far: Mesh[];
  always: Mesh[];
  shown: boolean;
}

/** Puts a street together from its files. `detail` 2, 1 or 0; `sharp` is the anisotropy the graphics card offers. */
export function buildStreet(art: StreetArt, map: MapDef, track: Track, detail: number, sharp: number, smooth: boolean): Street {
  const { head, meshes, tables } = art.pack;
  const { night, light: day } = head;
  const kit = art.kit.meshes;
  const a = air();
  const own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => {
    own.push(thing);
    return thing;
  };
  const tex = (image: ImageBitmap, options: Parameters<typeof texture>[1]): Texture => keep(texture(image, options));

  a.uSun.value.fromArray(day.sun);
  a.uSunCol.value.fromArray(day.sunCol);
  a.uSky.value.fromArray(day.sky);
  a.uFog.value.copy(linear(day.fog)).multiplyScalar(night ? 1 : 0.95);
  if (day.high) a.uHigh.value.fromArray(day.high);
  else a.uHigh.value.copy(a.uFog.value);
  a.uGlow.value.fromArray(day.sunCol).multiplyScalar(0.22 * (1 - clamp(day.sun[1], 0, 1)));
  a.uHaze.value.set(day.fogK, day.exposure);
  // The end of an open road is not its beginning, where the picture would start again.
  a.uRoad.value.set(track.length + (track.open ? 0.01 : 0), head.rows, head.reach, head.lightTop);
  a.uLight.value = tex(art.light, { data: true, sharp: Math.min(sharp, detail > 0 ? 8 : 2) });
  a.uDome.value = tex(art.dome, { data: true, repeat: true });
  a.uWalls.value = tex(art.walls, { data: true, repeat: true });
  const fronts = tex(art.fronts, { sharp: Math.min(sharp, detail > 0 ? 4 : 1) });
  // Seen along the road, a fence is squeezed sideways only.
  const cut = tex(art.cutouts, { sharp: Math.min(sharp, detail > 0 ? 4 : 1) });
  const tiled = { repeat: true, sharp: Math.min(sharp, detail > 0 ? 8 : 2) };
  const surfaces = { asphalt: tex(art.asphalt, tiled), paving: tex(art.paving, tiled), land: tex(art.land, tiled), wear: tex(art.wear, { data: true, repeat: true }) };

  const mHouse = keep(houses(a, fronts, night));
  const mSolid = keep(solids(a, night));
  const mCut = keep(cutouts(a, cut, night, smooth));
  const mGround = keep(ground(a, surfaces, { tint: head.tint, night, litter: head.litter, fine: detail > 0, paving: head.paving ?? 'da' }));
  mGround.uniforms.uPave.value = head.pave;
  (mGround.uniforms.uEnds.value as Vector2).set(track.start, track.open ? track.start + track.span : track.start);
  track.pads.forEach((p, i) => (mGround.uniforms.uPads.value as Vector4[])[i]?.set(p.s, p.d, p.hw, p.hl));

  const group = new Group();
  const count = Math.max(1, Math.round(track.length / PIECE));
  const size = track.length / count;
  const pieceOf = (s: number): number => Math.min(count - 1, Math.floor(metres(track, s) / size));
  const make = () => Array.from({ length: count }, () => ({ house: new Batch(3, true), solid: new Batch(4, false), cut: new Batch(4, true), near: new Batch(4, true), far: new Batch(4, true), nearSolid: new Batch(4, false), farSolid: new Batch(4, false) }));
  const batches = make();
  const random = rng(5);

  // Houses.
  head.fronts.forEach(([kind, x, y, z, turn, r, g, b, s], i) => {
    const m = meshes.get(`front${kind}`)!;
    const w = -m.lo[0];
    const h = m.hi[1];
    const grid = tables.frontLight.subarray(i * 24, i * 24 + 24);
    batches[pieceOf(s)].house.add(m, (o, first) => {
      o.put(m, first, x, y, z, turn, 1);
      for (let v = 0; v < m.nv; v++) {
        const gx = clamp((-m.position[v * 3] / w - 0.08) / 0.42, 0, 1.999);
        const gy = clamp(m.position[v * 3 + 1] / h * 3.3 - 0.2, 0, 2.999);
        const [cx, cy] = [Math.floor(gx), Math.floor(gy)];
        const q = (first + v) * 4;
        for (let c = 0; c < 2; c++) {
          const at = (row: number, col: number): number => grid[(row * 3 + col) * 2 + c];
          o.light[q + c] = lerp(lerp(at(cy, cx), at(cy, cx + 1), gx - cx), lerp(at(cy + 1, cx), at(cy + 1, cx + 1), gx - cx), gy - cy);
        }
        o.paint.set([Math.min(255, r * 1.15), Math.min(255, g * 1.15), Math.min(255, b * 1.15)], (first + v) * 3);
      }
    });
  });

  /** Coloured meshes: five bytes a corner, red, green, blue, what kind of colour, occlusion. */
  const solid = (batch: Batch, m: Raw, x: number, y: number, z: number, turn: number, k: number, tint: number, sun: number, sky: number, rise = 0): void => {
    batch.add(m, (o, first) => {
      o.put(m, first, x, y, z, turn, k, rise);
      const [tr, tg, tb] = [(tint >> 16) & 255, (tint >> 8) & 255, tint & 255];
      for (let v = 0; v < m.nv; v++) {
        const c = v * 5;
        const q = (first + v) * 4;
        const flag = m.data![c + 3];
        const tinted = flag === TINTED;
        o.paint[q] = tinted ? tr : m.data![c];
        o.paint[q + 1] = tinted ? tg : m.data![c + 1];
        o.paint[q + 2] = tinted ? tb : m.data![c + 2];
        o.light[q] = sun;
        o.light[q + 1] = (sky * m.data![c + 4]) / 255;
        o.light[q + 2] = flag === GLOWING ? 255 : 0;
      }
    });
  };
  const thin = detail === 0;
  head.props.forEach(([kind, x, y, z, turn, k, tint, s, rise], i) => {
    const name = head.kinds[kind];
    if (thin && (name.startsWith('parked') || name === 'stools') && random() < 0.5) return;
    const b = batches[pieceOf(s)];
    const put = (batch: Batch, m: Raw): void => solid(batch, m, x, y + (KERBED.has(name) ? 0.15 : 0), z, turn, k, tint, tables.propLight[i * 2], tables.propLight[i * 2 + 1], rise);
    const near = kit.get(`prop:${name}`)!;
    const far = kit.get(`far:${name}`);
    if (!far) return put(b.solid, near);
    put(b.nearSolid, near);
    put(b.farSolid, far);
  });

  // Wires over the street, a few thick ones for many when they are far away.
  for (const m of meshes.values()) {
    const [kind, at] = m.name.split(':');
    if (kind !== 'wires' && kind !== 'cables') continue;
    const b = batches[pieceOf(Number(at))];
    solid(kind === 'wires' ? b.nearSolid : b.farSolid, m, 0, 0, 0, 0, 1, 0, 120, 235);
  }

  // Trees: trunks with the furniture, leaves on their own.
  head.trees.forEach(([kind, v, x, y, z, turn, k, tint, s, back], i) => {
    const b = batches[pieceOf(s)];
    const sun = tables.treeLight[i * 2];
    const sky = tables.treeLight[i * 2 + 1];
    const [tr, tg, tb] = tint ? [(tint >> 16) & 255, (tint >> 8) & 255, tint & 255] : [128, 128, 128];
    // Autumn colours go on leaves without their green (`paint.a`), lifted to come out as they are meant.
    const lift = tint ? 1.5 : 1;
    for (const near of back ? [false] : [true, false]) {
      const tag = `${kind}${v}.${near ? 'near' : 'far'}`;
      const m = kit.get(`leaf:${tag}`)!;
      (near ? b.near : b.far).add(m, (o, first) => {
        o.put(m, first, x, y + 0.12, z, turn, k);
        const tone = 0.88 + ((i * 37) % 23) / 95;
        for (let c = 0; c < m.nv; c++) {
          const q = (first + c) * 4;
          o.paint[q] = Math.min(255, tr * lift * tone);
          o.paint[q + 1] = Math.min(255, tg * lift * tone);
          o.paint[q + 2] = Math.min(255, tb * lift * tone);
          o.paint[q + 3] = tint ? 255 : 0;
          o.light[q] = sun;
          o.light[q + 1] = (sky * m.data![c]) / 255;
          o.light[q + 2] = 255;
        }
      });
      const wood = kit.get(`wood:${tag}`);
      if (wood && !back) solid(near ? b.nearSolid : b.farSolid, wood, x, y + 0.12, z, turn, k, 0, sun * 0.45, sky);
    }
  });

  // Barriers. One starts at its corner and runs along our -x.
  head.cards.forEach(([who, x, y, z, turn, long, s], i) => {
    if (who >= 0) return;
    const at = (head.props.length + i) * 2;
    const [c, sn] = [Math.cos(turn), Math.sin(turn)];
    batches[pieceOf(s)].cut.add(CARD, (o, first) => {
      for (let k = 0; k < 4; k++) {
        const [px, py] = [-(CARD.position[k * 3] + 0.5) * long, CARD.position[k * 3 + 1]];
        const q = first + k;
        o.position.set([x + px * c, y + py * FENCE, z - px * sn], q * 3);
        o.normal.set([Math.round(sn * 100), 78, Math.round(c * 100), 0], q * 4);
        o.uv!.set([px < 0 ? 1 : 0.5, py * 0.12], q * 2);
        o.light.set([tables.propLight[at], tables.propLight[at + 1], 0, 0], q * 4);
        o.paint.set([150, 150, 150, 0], q * 4);
      }
    });
  });

  const pieces: Piece[] = [];
  const mesh = (g: BufferGeometry | null, m: Material, into: Mesh[]): void => {
    if (!g) return;
    const it = new Mesh(keep(g), m);
    it.matrixAutoUpdate = false;
    into.push(it);
    group.add(it);
  };
  const strips = roadStrips(track, map, head, count);
  batches.forEach((b, i) => {
    const piece: Piece = { at: (i + 0.5) * size, near: [], far: [], always: [], shown: true };
    mesh(strips[i], mGround, piece.always);
    mesh(b.house.build(), mHouse, piece.always);
    mesh(b.solid.build(), mSolid, piece.always);
    mesh(b.cut.build(), mCut, piece.always);
    mesh(b.far.build(), mCut, piece.far);
    mesh(b.farSolid.build(), mSolid, piece.far);
    if (detail > 0) {
      mesh(b.near.build(), mCut, piece.near);
      mesh(b.nearSolid.build(), mSolid, piece.near);
    }
    pieces.push(piece);
  });

  // Everything that lies on the ground, in long stretches: there is little of it and it is flat.
  const mMarks = keep(roadmarks(a, tex(art.roadmarks, { sharp: Math.min(sharp, detail > 0 ? 8 : 2) }), { night, fine: detail > 0 }));
  const lying = [...roadMarks(track, map, SEED), ...underfoot(track, head, tables, SEED)].filter((m) => detail > 0 || !FINE_DIRT.has(m.cell));
  const { crowd } = art.kit.head;
  const mCrowd = keep(crowdMaterial(a, tex(art.crowd, { sharp: 1 }), tex(art.relief, { data: true }), crowd, night, smooth));
  const people = onlookers(track, head, tables, crowd, SEED).filter(() => !thin || random() > 0.45);
  const stretches: { mesh: Mesh; x: number; z: number; r: number }[] = [];
  for (let from = 0; from < count; from += TOGETHER) {
    const here = <T extends { s: number }>(all: T[]): T[] => all.filter((m) => Math.floor(pieceOf(m.s) / TOGETHER) * TOGETHER === from);
    const [flat, standing] = [here(lying), here(people)];
    const lay = (g: BufferGeometry, m: Material, seen: number): Mesh => {
      const it = new Mesh(keep(g), m);
      it.matrixAutoUpdate = false;
      group.add(it);
      const { center, radius } = g.boundingSphere!;
      stretches.push({ mesh: it, x: center.x, z: center.z, r: radius + seen });
      return it;
    };
    if (flat.length) lay(layMarks(track, flat, art.kit.head.marks), mMarks, MARKS_SEEN).renderOrder = -1; // before anything else that can be seen through
    if (standing.length) lay(gather(standing), mCrowd, PEOPLE_SEEN);
  }

  // What stands alone: landmarks, towers, water, land and sky.
  const rest: Mesh[] = [];
  const marks = [...meshes.values()].filter((m) => m.name.startsWith('mark'));
  if (marks.length && art.marks) {
    const mMark = keep(houses(a, tex(art.marks, { sharp: Math.min(sharp, 4) }), night));
    const b = new Batch(3, true);
    for (const m of marks) {
      b.add(m, (o, first) => {
        o.put(m, first, 0, 0, 0, 0, 1);
        o.light.fill(255, first * 4, (first + m.nv) * 4);
        o.paint.fill(255, first * 3, (first + m.nv) * 3);
      });
    }
    mesh(b.build(), mMark, rest);
  }
  const towers = meshes.get('towers');
  if (towers) {
    const b = new Batch(3, true);
    b.add(towers, (o, first) => {
      o.put(towers, first, 0, 0, 0, 0, 1);
      for (let v = 0; v < towers.nv; v++) {
        o.light.set([230, 235, 0, 0], (first + v) * 4);
        o.paint.set(towers.data!.subarray(v * 3, v * 3 + 3), (first + v) * 3);
      }
    });
    mesh(b.build(), mHouse, rest);
  }
  const loose = new Batch(4, false);
  for (const [name, x, y, z, turn] of head.free) solid(loose, meshes.get(`prop:${name}`)!, x, y, z, turn, 1, 0xb03024, night ? 0 : 255, 245);
  mesh(loose.build(), mSolid, rest);

  const kinds = [...head.sides.left, ...head.sides.right].map((q) => q[2]);
  const wet = kinds.includes('river') || kinds.includes('lake');
  let mWater: ReturnType<typeof water> | null = null;
  if (wet) {
    mWater = keep(water(a, kinds.includes('river') ? 0x57482f : head.id === 'ho-guom' ? 0x2c4a30 : 0x35473f));
    mesh(flat(track, 1500, WATER_Y), mWater, rest);
  } else {
    mesh(land(track), mGround, rest);
  }
  const sky = new Mesh(keep(screen()), keep(heaven(a, head.bank)));
  sky.frustumCulled = false;
  sky.renderOrder = 10; // last: only where nothing else is
  group.add(sky);

  const reach = Math.min(640, 1.9 / day.fogK) * [0.7, 0.9, 1][detail];
  return {
    group, air: a, night,
    wall: (i) => track.hw[i] + head.pave,
    update(time, eye, far) {
      a.uHaze.value.x = day.fogK / far;
      mCut.uniforms.uTime.value = time;
      mCrowd.uniforms.uTime.value = time;
      mGround.uniforms.uTime.value = time;
      if (mWater) mWater.uniforms.uTime.value = time;
      for (const p of pieces) {
        const g = p.always[0].geometry.boundingSphere!;
        const d = Math.hypot(g.center.x - eye.x, g.center.z - eye.z) - g.radius * 0.6;
        const on = d < reach * far;
        const close = d < NEAR[detail];
        for (const m of p.always) m.visible = on;
        for (const m of p.near) m.visible = on && close;
        for (const m of p.far) m.visible = on && !close;
      }
      for (const q of stretches) q.mesh.visible = Math.hypot(q.x - eye.x, q.z - eye.z) < q.r;
    },
    dispose() {
      for (const thing of own) thing.dispose();
      for (const image of [art.fronts, art.marks, art.light, art.dome, art.walls]) image?.close();
    },
  };
}

/** These stand on the pavement, a kerb higher than the road; the barrier stands on the road's edge. */
const KERBED = new Set(['bench', 'planter', 'bin', 'cabinet', 'pole', 'stools', 'umbrella', 'cart', 'lamp_modern', 'lamp_classic', 'parked_sen', 'parked_loc', 'parked_ha_long', 'balustrade']);

/** Same road, same marks, on every machine. */
const SEED = 7;
/** Weak machines do without these: they are many, half see-through and hardly missed. */
const FINE_DIRT = new Set(['sand', 'seal', 'crackle', 'oil', 'seam', 'leaves', 'dry']);

/** Road, kerb stones and pavements, one strip per piece, over exactly the samples of the track. */
function roadStrips(track: Track, map: MapDef, head: StreetArt['pack']['head'], count: number): BufferGeometry[] {
  const { ds } = track;
  const crossings = crossingsOf(track, map);
  /** Steps from one sample to the next. The last one of a loop leads back to its first. */
  const steps = track.open ? track.n - 1 : track.n;
  const kindAt = (side: number, i: number): string => {
    const f = Math.min(i / steps, 0.99999);
    return (side < 0 ? head.sides.left : head.sides.right).find(([p, q]) => f >= p && f < q)?.[2] ?? 'houses';
  };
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
      const s = j * ds;
      const bend = Math.max(Math.abs(track.k[i]), Math.abs(track.k[sample(track, i + 3)]), Math.abs(track.k[sample(track, i - 3)]));
      const cross = crossings.reduce((near, q) => Math.min(near, Math.abs(q - s), track.open ? Infinity : track.length - Math.abs(q - s)), FAR_FROM_CROSSING);
      const lines = PAINTED[paintOf(map, metres(track, s) / track.length)] + Math.min(cross, FAR_FROM_CROSSING);
      const push = (d: number, y: number, kind: number, up: number, out_: number): void => {
        const side = Math.sign(d);
        P.push(track.x[i] - track.tz[i] * d, track.y[i] + y, track.z[i] + track.tx[i] * d);
        N.push(-track.tz[i] * side * out_, up, track.tx[i] * side * out_, 0);
        R.push(s, d, hw, kind);
        W.push(track.tx[i], track.tz[i], bend, lines);
      };
      const edge = hw + 0.42;
      const end = hw + head.pave;
      const strip = (side: number): [number, number, number, number, number][] => {
        const wet = kindAt(side, i);
        const isWet = wet === 'lake' || wet === 'river';
        // On the inside of a bend the land may not reach past its own centre.
        const most = track.k[i] * side < 0 ? 0.92 / Math.abs(track.k[i]) : Infinity;
        const back = Math.min(end + (isWet ? 0.5 : 34), Math.max(end, most));
        const deep = isWet || track.y[i] > 1.5 ? WATER_Y - 1.2 - track.y[i] : 0;
        return [
          [edge, 0, 0, 1, 0], [edge, 0, 1, 0, -1], [edge, 0.15, 1, 0, -1], [edge, 0.15, 1, 1, 0], [edge + 0.22, 0.15, 1, 1, 0], [edge + 0.22, 0.15, 2, 1, 0],
          [end + 0.5, 0.15, 2, 1, 0], [end + 0.5, 0.15, 3, 1, 0], [back, 0.12, 3, 1, 0], [back, 0.12, 1, 0, 1], [back, deep, 1, 0, 1],
        ];
      };
      const left = strip(-1);
      const right = strip(1);
      for (const [d, y, k, up, o] of left.reverse()) push(-d, y, k, up, o);
      push(-hw * 0.5, 0, 0, 1, 0);
      push(0.0001, 0, 0, 1, 0);
      push(hw * 0.5, 0, 0, 1, 0);
      for (const [d, y, k, up, o] of right) push(d, y, k, up, o);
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

/** Everything the houses hide: one plane just below the road, drawn as land. */
function land(track: Track): BufferGeometry {
  const g = flat(track, 700, -0.07);
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0]), 4));
  g.setAttribute('road', new BufferAttribute(new Float32Array([0, 400, 10, 3, 400, 400, 10, 3, 400, 800, 10, 3, 0, 800, 10, 3]), 4));
  g.setAttribute('way', new BufferAttribute(new Float32Array([0, 1, 0, 50, 0, 1, 0, 50, 0, 1, 0, 50, 0, 1, 0, 50]), 4));
  return g;
}

function screen(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
}
