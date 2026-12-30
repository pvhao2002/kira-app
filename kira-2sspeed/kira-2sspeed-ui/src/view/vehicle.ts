import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Matrix4, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import { WHO, type VehicleArt, type Who } from '../art/load';
import own from '../art/people/own.json';
import type { Raw } from '../art/unpack';
import { CARS, ITEMS, KINDS, type ColorItem, type Look, type ModelId } from '../shop/catalog';
import { AIR, linear, type Air } from './air';
import { OWN } from './taste';

/** Materials in the order of `art/palette.py`: colour, roughness, metal, clear coat, glow. */
type Row = [name: string, color: number, rough: number, metal: number, coat: number, glow: number];
const PALETTE: Row[] = [
  ['paint', 0xffffff, 0.35, 0.35, 1, 0], ['paint2', 0x24272c, 0.42, 0.3, 0.8, 0], ['black', 0x16171a, 0.55, 0, 0, 0],
  ['matte', 0x24262a, 0.85, 0, 0, 0], ['rubber', 0x17171a, 0.92, 0, 0, 0], ['chrome', 0xdfe3e8, 0.12, 1, 0, 0],
  ['alloy', 0x9aa0a8, 0.32, 1, 0, 0], ['steel', 0x6d727a, 0.45, 1, 0, 0], ['dark', 0x33363c, 0.4, 0.8, 0, 0],
  ['glass', 0x0b0e12, 0.05, 0, 1, 0], ['lens', 0xe8eef4, 0.08, 0.2, 1, 0], ['head', 0xfff6e6, 0.3, 0, 0, 1],
  ['tail', 0xc3140f, 0.15, 0, 1, 0.5], ['amber', 0xe8820c, 0.2, 0, 1, 0], ['seat', 0x1c1b1c, 0.6, 0, 0, 0],
  ['leather', 0x6b4a33, 0.5, 0, 0, 0], ['plate', 0xf4f5f2, 0.5, 0, 0, 0], ['brake', 0xb01a16, 0.4, 0.2, 0.5, 0],
  ['skin', 0xc78f6b, 0.6, 0, 0, 0], ['hair', 0x14100e, 0.66, 0, 0.04, 0], ['jacket', 0xffffff, 0.8, 0, 0, 0],
  ['jeans', 0x2b3a50, 0.95, 0, 0, 0], ['shoe', 0xe6e4de, 0.7, 0, 0, 0], ['helmet', 0xffffff, 0.3, 0, 1, 0],
  ['mask', 0x9fc0d8, 0.9, 0, 0, 0], ['visor', 0x15181c, 0.06, 0.1, 1, 0], ['zip', 0x3a3d42, 0.5, 0.5, 0, 0],
  ['inside', 0x0c0c0e, 0.95, 0, 0, 0], ['window', 0x0b0e12, 0.03, 0, 1, 0], ['rib', 0x808080, 0.95, 0, 0, 0],
  ['tips', 0x14100e, 0.66, 0, 0.04, 0],
  ...Array.from({ length: 8 }, (_, i): Row => [`own${i + 1}`, 0x808080, 0.85, 0, 0, 0]),
];
export const slot = (name: string): number => PALETTE.findIndex((p) => p[0] === name);
const PAINT = slot('paint');
const JACKET = slot('jacket');
const RIB = slot('rib');
const HELMET = slot('helmet');
const VISOR = slot('visor');
/** Eight colours whoever drives brings along, see `guests.py`. */
const OWN1 = slot('own1');
const OWNED: Record<Who, number[]> = own;
const TAIL = slot('tail');

/** Pieces that move on their own: 0 body, 1 front wheel (left on cars), 2 rear wheels, 3 handlebar or steering wheel, 4 right front wheel, 5 rider, 6 the rider's head. */
const PARTS = 7;

/** Numbers about a model that its mesh does not tell. Metres, x to the left, z forwards. */
export interface Frame {
  two: boolean;
  /** Axles: distance from the middle and wheel radius. */
  front: number;
  rear: number;
  rf: number;
  rr: number;
  /** Half the distance between the wheels of an axle. */
  track: number;
  /** A point on the steering axis and its lean backwards. */
  steer: [y: number, z: number, rake: number];
  /** Where the driver's hips and neck are, for leaning and looking. */
  hip: [x: number, y: number, z: number];
  neck: [x: number, y: number, z: number];
  exhausts: [x: number, y: number, z: number][];
  half: { w: number; l: number };
  /** How far in front of the middle the headlights are. */
  lamp: number;
}

const scooter = (f: number, r: number, rf: number, rr: number, bar: [number, number], hip: [number, number], neck: [number, number], pipe: [number, number, number], lamp: number): Frame => ({
  two: true, front: f, rear: r, rf, rr, track: 0, steer: [bar[0], bar[1], 0.42], hip: [0, hip[0], hip[1]], neck: [0, neck[0], neck[1]], exhausts: [pipe], half: { w: 0.36, l: 0.95 }, lamp,
});
const car = (f: number, r: number, rf: number, rr: number, track: number, wheel: [number, number], hip: [number, number], neck: [number, number], pipes: [number, number, number][], half: [number, number], lamp: number): Frame => ({
  two: false, front: f, rear: r, rf, rr, track, steer: [wheel[0], wheel[1], 0.42], hip: [0.37, hip[0], hip[1]], neck: [0.37, neck[0], neck[1]], exhausts: pipes, half: { w: half[0], l: half[1] }, lamp,
});

export const FRAMES: Record<ModelId, Frame> = {
  sen: scooter(0.655, -0.585, 0.25, 0.254, [0.98, 0.35], [0.856, -0.27], [1.36, -0.13], [-0.16, 0.3, -0.8], 0.46),
  loc: scooter(0.68, -0.6, 0.254, 0.258, [0.975, 0.36], [0.866, -0.275], [1.36, -0.1], [-0.172, 0.375, -0.81], 0.58),
  'ha-long': scooter(0.715, -0.645, 0.288, 0.292, [1.02, 0.39], [0.9, -0.3], [1.4, -0.16], [-0.17, 0.355, -0.91], 0.5),
  'thang-long': car(1.6, -1.42, 0.348, 0.348, 0.815, [0.85, 0.46], [0.475, -0.17], [1.02, -0.36], [[0.6, 0.322, -2.44], [-0.6, 0.322, -2.44]], [0.94, 2.47], 2.4),
  'cuu-long': car(1.93, -1.62, 0.392, 0.392, 0.85, [1.0, 0.58], [0.62, -0.06], [1.17, -0.25], [[0.62, 0.34, -2.8], [-0.62, 0.34, -2.8]], [1.0, 2.83], 2.75),
  bao: car(1.3, -1.28, 0.335, 0.356, 0.83, [0.735, 0.4], [0.425, -0.15], [0.94, -0.4], [[0.115, 0.54, -2.22], [-0.115, 0.54, -2.22]], [0.98, 2.24], 2.0),
};

const item = (list: readonly ColorItem[], i: number): ColorItem => list[i] ?? list[0];
export const carOf = (look: Look) => CARS[look[0]] ?? CARS[0];
export const wornBy = (look: Look, kind: Exclude<(typeof KINDS)[number], 'car'>): ColorItem => item(ITEMS[kind], look[KINDS.indexOf(kind)]);
export const paintOf = (look: Look): number => wornBy(look, 'paint').color ?? carOf(look).color;
export const riderOf = (look: Look): Who => WHO[look[KINDS.indexOf('who')]] ?? WHO[0];
/** Jacket and helmet: what was bought, or the driver's own. */
export function dressOf(look: Look): { color: number; helmet: number; leather: boolean } {
  const first = OWN[riderOf(look)];
  const { color, helmet = first.helmet, leather = false } = wornBy(look, 'wear');
  return { color: color ?? first.color, helmet, leather };
}

/** Geometry of one or more parts of a vehicle file in a single buffer. */
function join(raws: Raw[]): BufferGeometry {
  const nv = raws.reduce((s, r) => s + r.nv, 0);
  const position = new Float32Array(nv * 3);
  const normal = new Int8Array(nv * 4);
  const data = new Uint8Array(nv * 4);
  const index = new Uint16Array(raws.reduce((s, r) => s + r.index.length, 0));
  let v = 0;
  let t = 0;
  for (const r of raws) {
    position.set(r.position, v * 3);
    normal.set(r.normal!, v * 4);
    for (let i = 0; i < r.nv; i++) for (let c = 0; c < 3; c++) data[(v + i) * 4 + c] = r.data![i * r.cols + c];
    for (const i of r.index) index[t++] = i + v;
    v += r.nv;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 4, true));
  g.setAttribute('part', new BufferAttribute(data, 4));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  // Riders lean and wheels turn past where they stand in the file.
  g.boundingSphere!.radius += 0.6;
  return g;
}

const riderIn = (art: VehicleArt, who: Who): Raw => art.riders.get(who)!.meshes.get('rider')!;

export interface VehicleGeometry {
  solid: BufferGeometry;
  glass: BufferGeometry | null;
  /** The whole of it in few triangles, for its shadow and from far away. */
  shade: BufferGeometry;
}
export function geometryOf(art: VehicleArt, who: Who): VehicleGeometry {
  const { meshes } = art.pack;
  const glass = meshes.get('glass');
  return { solid: join([meshes.get('body')!, riderIn(art, who)]), glass: glass ? join([glass]) : null, shade: join([meshes.get('shade') ?? meshes.get('body')!]) };
}

/** Whoever drives, without the vehicle. */
export const personOf = (art: VehicleArt, who: Who): BufferGeometry => join([riderIn(art, who)]);

/** Only the helmet, and where the eyes of its owner are. */
export function helmetOf(art: VehicleArt, who: Who): { shape: BufferGeometry; eye: Vector3 } {
  const shape = personOf(art, who);
  const [part, position, index] = [shape.getAttribute('part'), shape.getAttribute('position'), shape.getIndex()!];
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const of = part.getX(index.getX(i));
    if (of === HELMET || of === VISOR) for (let k = 0; k < 3; k++) keep.push(index.getX(i + k));
  }
  let [low, high, front] = [Infinity, -Infinity, -Infinity];
  for (let i = 0; i < part.count; i++) {
    if (part.getX(i) !== VISOR) continue;
    low = Math.min(low, position.getY(i));
    high = Math.max(high, position.getY(i));
    front = Math.max(front, position.getZ(i));
  }
  shape.setIndex(keep);
  return { shape, eye: new Vector3(0, (low + high) / 2, front - 0.055) };
}

/** Colours and moving parts of one vehicle or person; the materials share them. */
export class VehicleUniforms {
  readonly parts: Matrix4[];
  readonly base = PALETTE.map(([, c, rough]) => {
    const l = linear(c);
    return new Vector4(l.x, l.y, l.z, rough);
  });
  readonly kind = PALETTE.map(([, , , metal, coat, glow]) => new Vector4(metal, coat, glow, 0));
  /** Metres along the lap, metres to the right, height over the road. */
  readonly at: Vector3;
  readonly way: Vector2;
  /** Metres from the middle of the road to the houses. */
  readonly wall: { value: number };

  /** `on`: what this one rides on, it is always at the same place. */
  constructor(pieces = PARTS, on?: VehicleUniforms) {
    this.at = on?.at ?? new Vector3();
    this.way = on?.way ?? new Vector2(0, 1);
    this.wall = on?.wall ?? { value: 20 };
    this.parts = Array.from({ length: pieces }, () => new Matrix4());
  }

  wear(look: Look): void {
    const set = (i: number, hex: number, share = 1): void => {
      const l = linear(hex);
      this.base[i].set(l.x * share, l.y * share, l.z * share, this.base[i].w);
    };
    const paint = paintOf(look);
    set(PAINT, paint);
    // White and very light paints are solid colours, the rest is metallic.
    const light = (((paint >> 16) & 255) + ((paint >> 8) & 255) + (paint & 255)) / 765;
    this.kind[PAINT].x = light > 0.8 ? 0.02 : 0.42;
    const { color, helmet, leather } = dressOf(look);
    set(JACKET, color);
    set(RIB, color, 0.4);
    set(HELMET, helmet);
    this.base[JACKET].w = leather ? 0.42 : 0.8;
    // The rest as in the picture of who it is.
    OWNED[riderOf(look)].forEach((c, i) => set(OWN1 + i, c));
  }

  /** Lights up the tail when braking. */
  set braking(on: boolean) {
    this.kind[TAIL].z = on ? 2.6 : 0.5;
  }
}

/** Where a corner belongs: on a vehicle to one moving piece, on a dancer to three joints with their shares. */
export const JOINED = /* glsl */ `
  attribute vec4 part;
  uniform mat4 uParts[PIECES];
  #ifdef SKIN
    attribute vec3 joint; attribute vec3 share;
    mat4 piece() { return uParts[int(joint.x + 0.5)] * share.x + uParts[int(joint.y + 0.5)] * share.y + uParts[int(joint.z + 0.5)] * share.z; }
  #else
    mat4 piece() { return uParts[int(part.y + 0.5)]; }
  #endif
`;
const VERTEX = /* glsl */ `
  ${JOINED}
  uniform vec4 uBase[${PALETTE.length}]; uniform vec4 uKind[${PALETTE.length}];
  centroid varying vec3 vN; varying vec3 vP, vBase; varying vec4 vSkin; varying float vAo;
  flat varying vec3 vFall;
`;
export const PLACE = /* glsl */ `
  mat4 m = piece();
  vec4 w = modelMatrix * (m * vec4(position, 1.0));
`;

/** Paint, metal, glass, cloth and skin of vehicles and riders. Mirrors the street it drives through. */
export function vehicleMaterial(air: Air, u: VehicleUniforms, options: { night: boolean; glass?: boolean; fine: boolean; street: boolean; ghost?: boolean }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, uParts: { value: u.parts }, uBase: { value: u.base }, uKind: { value: u.kind }, uAt: { value: u.at }, uWay: { value: u.way }, uWall: u.wall },
    defines: { PIECES: u.parts.length, ...(options.night ? { NIGHT: 1 } : {}), ...(options.glass ? { GLASS: 1 } : {}), ...(options.fine ? { FINE: 1 } : {}), ...(options.street ? { STREET: 1 } : {}), ...(options.ghost ? { GHOST: 1 } : {}) },
    transparent: options.glass === true,
    depthWrite: options.glass !== true,
    vertexShader: /* glsl */ `
      ${AIR}
      ${VERTEX}
      uniform vec3 uAt;
      void main() {
        ${PLACE}
        int k = int(part.x + 0.5);
        vBase = uBase[k].rgb;
        vSkin = vec4(uBase[k].w, uKind[k].xyz);
        vAo = part.z / 255.0;
        vN = mat3(modelMatrix) * (mat3(m) * normal);
        vP = w.xyz;
        #ifdef STREET
          vFall = lightOn(uAt.xy, 3.5);
        #else
          vFall = uSky + uSunCol * max(uSun.y, 0.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      centroid varying vec3 vN; varying vec3 vP, vBase; varying vec4 vSkin; varying float vAo; flat varying vec3 vFall;
      uniform vec3 uAt; uniform vec2 uWay; uniform float uWall;
      vec3 around(vec3 r, float lod) {
        #ifdef STREET
          if (r.y < 0.0) {
            // The road, brighter where it is lit.
            vec3 road = vFall * 0.13;
            vec3 low = street(normalize(vec3(r.x, 0.012 - r.y * 0.25, r.z)), vec3(uAt.xy, 0.8), uWay, uWall, lod);
            return mix(low, road, smoothstep(0.0, 0.22, -r.y));
          }
          return street(r, vec3(uAt.xy, uAt.z + 0.8), uWay, uWall, lod);
        #else
          return dome(vec3(r.x, abs(r.y), r.z), lod) * (r.y < 0.0 ? 0.30 : 1.0);
        #endif
      }
      void main() {
        #ifdef GHOST
          // Every other pixel or so is left out: see-through without sorting anything.
          if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > 0.62) discard;
        #endif
        vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
        #ifndef GLASS
          if (!gl_FrontFacing) n = -n;
        #endif
        float nv = max(dot(n, v), 0.0);
        float rough = vSkin.x, metal = vSkin.y, coat = vSkin.z, glow = vSkin.w;
        vec3 r = reflect(-v, n);
        // Where the surface turns quickly from pixel to pixel, a mirror image would sparkle: blur it there.
        float blur = log2(max(length(fwidth(r)) * 330.0, 1.0));
        float still = clamp(1.3 - length(fwidth(n)) * 7.0, 0.0, 1.0);
        #ifdef NIGHT
          vec3 sun = vec3(0.0);
          vec3 above = vFall * 1.15, beside = vFall * 0.75 + uSky, below = vFall * 0.16;
        #else
          float lit = clamp((dot(vFall, vec3(0.333)) - dot(uSky, vec3(0.32))) / max(dot(uSunCol, vec3(0.333)) * max(uSun.y, 0.05) * 0.75, 0.01), 0.0, 1.0);
          vec3 sun = uSunCol * lit;
          vec3 above = uSky, beside = uSky * 0.72 + sun * 0.05, below = vFall * 0.20;
        #endif
        vec3 amb = mix(mix(beside, above, max(n.y, 0.0)), below, max(-n.y, 0.0)) * vAo;
        float nl = max(dot(n, uSun), 0.0);
        float shade = smoothstep(0.0, 0.45, vAo);
        vec3 c = vBase * (1.0 - metal * 0.85) * (amb + sun * nl * shade);
        float occ = mix(vAo * vAo, 1.0, 0.18);
        float fres = pow(1.0 - nv, 5.0);
        vec3 f0 = mix(vec3(0.04), vBase, metal);
        vec3 h = normalize(uSun + v);
        float nh = max(dot(n, h), 0.0);
        #ifdef FINE
          c += around(r, max(rough * 6.5, blur)) * (f0 + (max(vec3(1.0 - rough), f0) - f0) * fres) * occ * (1.0 - rough * 0.55);
        #else
          c += mix(below, above * 1.1, smoothstep(-0.3, 0.6, r.y)) * f0 * occ;
        #endif
        float gloss = 2.0 / max(rough * rough * rough * rough, 0.0004);
        c += sun * f0 * pow(nh, gloss) * min(gloss * 0.12, 26.0) * nl * shade;
        #ifdef GLASS
          float a = mix(0.42, 0.96, fres);
          vec3 g = vec3(0.006, 0.008, 0.010) + around(r, max(0.5, blur)) * (0.055 + 0.945 * fres) + sun * pow(nh, 1400.0) * 9.0 * still;
          gl_FragColor = vec4(film(haze(g / max(a, 0.01), vP)).rgb, a);
        #else
          float fc = coat * (0.045 + 0.955 * fres);
          c = c * (1.0 - fc) + around(r, max(0.6, blur)) * fc * occ;
          c += sun * coat * pow(nh, 1100.0) * 7.0 * shade * still;
          c += vBase * glow * 1.6;
          gl_FragColor = film(haze(c, vP));
        #endif
        #ifdef GHOST
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.42, 0.86, 1.0), min(0.55 + 0.4 * fres, 0.95));
        #endif
      }`,
  });
}

/** Draws a vehicle's shadow: every corner slides along the sunlight down to the road. */
export function shadowMaterial(u: { parts: Matrix4[] }, sun: { value: Vector3 }, floor: { value: number }, skin = false): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uParts: { value: u.parts }, uSun: sun, uFloor: floor },
    defines: { PIECES: u.parts.length, ...(skin ? { SKIN: 1 } : {}) },
    vertexShader: /* glsl */ `
      ${JOINED}
      uniform vec3 uSun; uniform float uFloor;
      void main() {
        ${PLACE}
        w.xyz -= uSun * max(0.0, w.y - uFloor) / max(uSun.y, 0.12);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); }',
    blending: AdditiveBlending, transparent: true, side: DoubleSide, depthTest: false, depthWrite: false,
  });
}
