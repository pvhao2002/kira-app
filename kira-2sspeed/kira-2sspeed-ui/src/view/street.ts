import { BufferAttribute, BufferGeometry, Group, Mesh, type Material, type Texture, type Vector2, type Vector3 as V3, type Vector4 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { NearArt, StreetArt } from '../art/load';
import type { Pack, Raw } from '../art/unpack';
import { clamp, lerp, rng } from '../sim/math';
import { BARRIER } from '../sim/solid';
import type { MapDef, Track } from '../sim/track';
import { air, linear, texture, type Air } from './air';
import { crowdMaterial, gather, onlookers } from './crowd';
import { hill, hills } from './hills';
import { farLand, roadStrips, waters } from './land';
import { Grass, turfOf } from './grass';
import { cutouts, ground, heaven, houses, roadmarks, solids, water } from './materials';
import { floorAt, LAND } from './pavement';
import { cutRoad } from './pieces';
import { layMarks, roadMarks, underfoot } from './roadmarks';
import { festive } from './tet';

/** Road marks and people are drawn for so many pieces at once, marks only as far as they can be told apart. */
const TOGETHER = 4;
const MARKS_SEEN = 190;
const PEOPLE_SEEN = 330;
/** Metres across from which on something on its own is a landmark: drawn by itself, and from farther away than the houses. */
const LARGE = 14;
const LARGE_SEEN = 1.5;
/** Trees and intricate furniture closer than this are shown in full, by detail. */
const NEAR = [0, 45, 80];
const TINTED = 255;
const GLOWING = 128;
/** Red of old temples. */
const LACQUER = 0xb03024;
/** How far a hedge moves in the wind, of what leaves on a tree do. */
const STIR = 77;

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
  near: Float32Array | null = null;
  light!: Uint8Array;
  paint!: Uint8Array;

  /** `sharp`: with a second picture for close by. */
  constructor(private readonly paintSize: 3 | 4, private readonly mapped: boolean, private readonly sharp = false) {}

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
    if (this.sharp) this.near = new Float32Array(n * 3);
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
    if (this.near) g.setAttribute('near', new BufferAttribute(this.near, 3));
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
  near: Mesh[];
  far: Mesh[];
  /** The ground comes first and tells how far away all of it is. */
  always: Mesh[];
}

/** The sun is gone and the sky is one grey lid. By night the clouds only take the stars and hold the light of the town. */
function cloud(a: Air, night: boolean): void {
  if (night) {
    a.uFog.value.multiplyScalar(1.35);
    a.uRain.value.set(a.uFog.value.x, a.uFog.value.y, a.uFog.value.z, 0.55);
    return;
  }
  const bright = (a.uSky.value.x + a.uSky.value.y + a.uSky.value.z) / 3 * 0.92;
  a.uSky.value.set(0.94, 1, 1.05).multiplyScalar(bright);
  a.uSunCol.value.multiplyScalar(0.05);
  a.uGlow.value.setScalar(0);
  const grey = Math.min(0.62, (a.uFog.value.x + a.uFog.value.y + a.uFog.value.z) / 3 * 0.75);
  a.uFog.value.set(0.90, 1, 1.08).multiplyScalar(grey);
  a.uHigh.value.copy(a.uFog.value).multiplyScalar(0.85);
  a.uRain.value.set(a.uFog.value.x, a.uFog.value.y, a.uFog.value.z, 0.96);
}

/** Furniture that is there for a race only. */
export const RACING = (kind: string): boolean => kind === 'barrier' || kind.startsWith('gate ');
/** What somebody on foot sees better: ground floors, and the furniture `close` has. */
export interface Afoot {
  near: NearArt | null;
  close: Pack<object> | null;
}
/** Out of the way of every road. */
const NOWHERE = -1e5;

/** Puts a street together from its files. `detail` 2, 1 or 0; `sharp` is the anisotropy the graphics card offers. `afoot`: on an ordinary day, for somebody who walks: nothing of a race, nobody painted on cards, sharper ground floors. */
export function buildStreet(art: StreetArt, map: MapDef, track: Track, detail: number, sharp: number, smooth: boolean, { tet = false, rain = false, afoot }: { tet?: boolean; rain?: boolean; afoot?: Afoot } = {}): Street {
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
  a.uHigh.value.fromArray(day.high);
  a.uGlow.value.fromArray(day.sunCol).multiplyScalar(0.22 * (1 - clamp(day.sun[1], 0, 1)));
  a.uHaze.value.set(day.fogK, day.exposure);
  if (rain) cloud(a, night);
  const thick = day.fogK * (rain ? 1.5 : 1);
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

  const near = afoot?.near ?? null;
  const mHouse = keep(houses(a, fronts, night, near && tex(near.picture, { sharp: Math.min(sharp, 8) })));
  const mSolid = keep(solids(a, night, afoot !== undefined));
  const mCut = keep(cutouts(a, cut, night, smooth));
  const mGround = keep(ground(a, surfaces, { tint: head.tint, night, litter: head.litter, fine: detail > 0, paving: head.paving, rain, afoot: !!afoot }));
  mGround.uniforms.uPave.value = head.pave;
  if (afoot) (mGround.uniforms.uEnds.value as Vector2).set(NOWHERE, NOWHERE);
  else (mGround.uniforms.uEnds.value as Vector2).set(track.start, track.open ? track.start + track.span : track.start);
  if (!afoot) track.pads.forEach((p, i) => (mGround.uniforms.uPads.value as Vector4[])[i]?.set(p.s, p.d, p.hw, p.hl));

  const group = new Group();
  const { count, host, pieceOf } = cutRoad(track);
  const make = () => Array.from({ length: count }, () => ({ house: new Batch(3, true, near !== null), solid: new Batch(4, false), cut: new Batch(4, true), near: new Batch(4, true), far: new Batch(4, true), nearSolid: new Batch(4, false), farSolid: new Batch(4, false) }));
  const batches = make();
  const random = rng(5);

  // Houses.
  head.fronts.forEach(([kind, x, y, z, turn, r, g, b, s], i) => {
    const m = meshes.get(`front${kind}`)!;
    const w = -m.lo[0];
    const h = m.hi[1];
    const grid = tables.frontLight.subarray(i * 24, i * 24 + 24);
    const box = near?.boxes[kind];
    batches[pieceOf(s)].house.add(m, (o, first) => {
      o.put(m, first, x, y, z, turn, 1);
      if (o.near && box && m.uv) sharpen(o.near, first, m.uv, box);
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
  const solid = (batch: Batch, m: Raw, x: number, y: number, z: number, turn: number, k: number, tint: number, sun: number, sky: number, rise = 0, bark = false): void => {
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
        if (bark) o.light[q + 3] = 255;
      }
    });
  };
  const thin = detail === 0;
  head.props.forEach(([kind, x, y, z, turn, k, tint, s, rise], i) => {
    const name = head.kinds[kind];
    if (afoot && RACING(name)) return;
    if (thin && (name.startsWith('parked') || name === 'stools') && random() < 0.5) return;
    const b = batches[pieceOf(s)];
    const up = y + floorAt(track, head, x, z, s);
    const put = (batch: Batch, m: Raw): void => solid(batch, m, x, up, z, turn, k, tint, tables.propLight[i * 2], tables.propLight[i * 2 + 1], rise);
    // What stands beside this road only comes with its own file.
    const near = ((detail > 1 && afoot?.close?.meshes.get(`prop:${name}`)) || (kit.get(`prop:${name}`) ?? meshes.get(`prop:${name}`)))!;
    const far = kit.get(`far:${name}`) ?? meshes.get(`far:${name}`);
    if (!far) return put(b.solid, near);
    put(b.nearSolid, near);
    put(b.farSolid, far);
  });

  if (tet) {
    for (const { near, far, x, y, z, turn, size, s, pot } of festive(track, head, map)) {
      const b = batches[pieceOf(s)];
      // Lit like whatever stands next to it.
      let next = -1;
      let best = 40 ** 2;
      head.props.forEach((p, i) => {
        const d = (p[1] - x) ** 2 + (p[3] - z) ** 2;
        if (d < best) [best, next] = [d, i];
      });
      const [sun, sky] = next < 0 ? [night ? 0 : 200, 235] : [tables.propLight[next * 2], tables.propLight[next * 2 + 1]];
      const up = pot ? y + floorAt(track, head, x, z, s) : y;
      solid(b.nearSolid, near, x, up, z, turn, size, 0, sun, sky);
      solid(b.farSolid, far, x, up, z, turn, size, 0, sun, sky);
    }
  }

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
    const up = y + LAND;
    // Behind the houses one sees crowns only; in woods some way off one sees all of a tree, but never from close by.
    const woods = back === 2;
    for (const near of back ? [false] : [true, false]) {
      const tag = `${kind}${v}.${near ? 'near' : 'far'}`;
      const m = kit.get(`leaf:${tag}`)!;
      (near ? b.near : woods ? b.cut : b.far).add(m, (o, first) => {
        o.put(m, first, x, up, z, turn, k);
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
      const wood = afoot?.close?.meshes.get(`wood:${tag}`) ?? kit.get(`wood:${tag}`);
      if (wood && back !== 1) solid(near ? b.nearSolid : woods ? b.solid : b.farSolid, wood, x, up, z, turn, k, 0, sun * 0.45, sky, 0, true);
    }
  });

  // Barriers, rails, fences, hedges. One starts at its corner and runs along our -x.
  const strips = art.kit.head.strips;
  head.cards.forEach(([who, x, y, z, turn, long, s, climb = 0], i) => {
    if (who >= 0 || (afoot && who === BARRIER)) return;
    const [low, top, , high, leafy] = strips[-1 - who];
    const at = (head.props.length + i) * 2;
    const [c, sn] = [Math.cos(turn), Math.sin(turn)];
    const up = y + floorAt(track, head, x, z, s);
    batches[pieceOf(s)].cut.add(CARD, (o, first) => {
      for (let k = 0; k < 4; k++) {
        const [px, py] = [-(CARD.position[k * 3] + 0.5) * long, CARD.position[k * 3 + 1]];
        const q = first + k;
        o.position.set([x + px * c, up + py * high - (px / long) * climb, z - px * sn], q * 3);
        o.normal.set([Math.round(sn * 100), 78, Math.round(c * 100), 0], q * 4);
        o.uv!.set([px < 0 ? 1 : 0.5, lerp(low, top, py)], q * 2);
        o.light.set([tables.propLight[at], tables.propLight[at + 1], leafy ? py * STIR : 0, 0], q * 4);
        o.paint.set(leafy ? [138, 138, 138, 0] : [150, 150, 150, 0], q * 4);
      }
    });
  });

  // What there is only once. The large ones are seen from afar.
  const large: typeof head.free = [];
  for (const one of head.free) {
    const [name, x, y, z, turn, s] = one;
    const m = meshes.get(`prop:${name}`)!;
    if (Math.max(m.hi[0] - m.lo[0], m.hi[1] - m.lo[1], m.hi[2] - m.lo[2]) > LARGE) large.push(one);
    else solid(batches[pieceOf(s)].solid, m, x, y, z, turn, 1, LACQUER, night ? 0 : 255, 245);
  }

  const reach = Math.min(day.seen ?? 640, 1.9 / day.fogK) * [0.7, 0.9, 1][detail];
  const pieces: Piece[] = [];
  const mesh = (g: BufferGeometry | null, m: Material, into: Mesh[]): void => {
    if (!g) return;
    const it = new Mesh(keep(g), m);
    it.matrixAutoUpdate = false;
    into.push(it);
    group.add(it);
  };
  const bed = roadStrips(track, map, head, count);
  batches.forEach((b, i) => {
    if (host[i] !== i) return; // drawn with the other side of the avenue
    const piece: Piece = { near: [], far: [], always: [] };
    mesh(joined(bed.filter((_, j) => host[j] === i)), mGround, piece.always);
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
  const mMarks = keep(roadmarks(a, tex(art.roadmarks, { sharp: Math.min(sharp, detail > 0 ? 8 : 2) }), { night, fine: detail > 0, rain }));
  const lying = [...roadMarks(track, map, SEED), ...underfoot(track, afoot ? { ...head, cards: [] } : head, tables, SEED)].filter((m) => detail > 0 || !FINE_DIRT.has(m.cell));
  const { crowd } = art.kit.head;
  const mCrowd = keep(crowdMaterial(a, tex(art.crowd, { sharp: 1 }), tex(art.relief, { data: true }), crowd, night, smooth));
  const people = afoot ? [] : onlookers(track, head, tables, crowd, SEED).filter(() => !thin || random() > 0.45);
  // Landmarks are part of the houses' picture of their own; those close together are drawn together.
  const marks = head.marks.map((s, i) => ({ s, m: meshes.get(`mark${i}`)! }));
  const mMark = art.marks && keep(houses(a, tex(art.marks, { sharp: Math.min(sharp, 4) }), night));
  const stretches: { mesh: Mesh; x: number; z: number; r: number; seen: number; large: boolean }[] = [];
  const lay = (g: BufferGeometry, m: Material, seen: number, alone = false): Mesh => {
    const it = new Mesh(keep(g), m);
    it.matrixAutoUpdate = false;
    group.add(it);
    const { center, radius } = g.boundingSphere!;
    stretches.push({ mesh: it, x: center.x, z: center.z, r: radius, seen, large: alone });
    return it;
  };
  for (let from = 0; from < count; from += TOGETHER) {
    const here = <T extends { s: number }>(all: T[]): T[] => all.filter((m) => Math.floor(pieceOf(m.s) / TOGETHER) * TOGETHER === from);
    const [flat, standing, famous] = [here(lying), here(people), here(marks)];
    if (flat.length) lay(layMarks(track, flat, art.kit.head.marks, head), mMarks, MARKS_SEEN).renderOrder = -1; // before anything else that can be seen through
    if (standing.length) lay(gather(standing), mCrowd, PEOPLE_SEEN);
    if (!famous.length || !mMark) continue;
    const b = new Batch(3, true);
    for (const { m } of famous) {
      b.add(m, (o, first) => {
        o.put(m, first, 0, 0, 0, 0, 1);
        o.light.fill(255, first * 4, (first + m.nv) * 4);
        o.paint.fill(255, first * 3, (first + m.nv) * 3);
      });
    }
    lay(b.build()!, mMark, reach * LARGE_SEEN, true);
  }
  for (const [name, x, y, z, turn] of large) {
    const b = new Batch(4, false);
    solid(b, meshes.get(`prop:${name}`)!, x, y, z, turn, 1, LACQUER, night ? 0 : 255, 245);
    lay(b.build()!, mSolid, reach * LARGE_SEEN, true);
  }

  // What stands alone: towers, water, land and sky.
  const rest: Mesh[] = [];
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
  const wet = waters(track, head);
  const mWater = wet && keep(water(a));
  if (mWater) mesh(wet, mWater, rest);
  const slopes: BufferGeometry[] = [];
  if (head.hills) {
    const mHill = keep(hills(a, surfaces, head.hills.rock, night, !!afoot));
    for (const m of meshes.values()) {
      if (!m.name.startsWith('hill:')) continue;
      slopes.push(hill(m));
      mesh(slopes[slopes.length - 1], mHill, rest);
    }
  } else if (head.water !== 'all') mesh(farLand(track, head), mGround, rest);
  const grass = afoot && detail > 0 ? keep(new Grass(turfOf(bed, slopes), a, surfaces, { fine: detail > 1 })) : null;
  if (grass) group.add(grass.mesh);
  const sky = new Mesh(keep(screen()), keep(heaven(a, head.bank)));
  sky.frustumCulled = false;
  sky.renderOrder = 10; // last: only where nothing else is
  group.add(sky);

  return {
    group, air: a, night,
    wall: (i) => track.hw[i] + head.pave,
    update(time, eye, far) {
      a.uHaze.value.x = thick / far;
      mCut.uniforms.uTime.value = time;
      mCrowd.uniforms.uTime.value = time;
      mGround.uniforms.uTime.value = time;
      grass?.update(time, eye.x, eye.z);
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
      for (const q of stretches) q.mesh.visible = Math.hypot(q.x - eye.x, q.z - eye.z) < q.r + q.seen * (q.large ? far : 1);
    },
    dispose() {
      for (const thing of own) thing.dispose();
      for (const image of [art.fronts, art.marks, art.light, art.dome, art.walls, near?.picture]) image?.close();
    },
  };
}

/** Where every corner of a front is in the picture for close by. */
function sharpen(out: Float32Array, first: number, uv: Float32Array, [u0, v0, w, h, u, v, wide, high, up, tall]: number[]): void {
  for (let i = 0; i < uv.length / 2; i++) {
    const [x, y] = [(uv[i * 2] - u0) / w, (uv[i * 2 + 1] - v0) / h];
    out[(first + i) * 3] = u + x * wide;
    out[(first + i) * 3 + 1] = v + y * high;
    // Some corners have a colour from elsewhere in the picture.
    out[(first + i) * 3 + 2] = x < -0.01 || x > 1.01 || y < -0.01 ? -9 : 1 - (y * tall) / up;
  }
}

/** Same road, same marks, on every machine. */
const SEED = 7;
/** Weak machines do without these: they are many, half see-through and hardly missed. */
const FINE_DIRT = new Set(['sand', 'seal', 'crackle', 'oil', 'seam', 'leaves', 'dry']);

function joined(parts: BufferGeometry[]): BufferGeometry {
  if (parts.length === 1) return parts[0];
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}

function screen(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
}
