import {
  BufferAttribute, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, FrontSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, NearestFilter, PlaneGeometry,
  RGBAFormat, ShaderMaterial, Vector3, type PerspectiveCamera, type Scene, type Texture,
} from 'three';
import type { PassersArt, PassersHead } from '../art/load';
import { toMatrix } from '../art/motion';
import { columns, type Pack, type Raw } from '../art/unpack';
import { CLIPS, type Shown } from '../sim/passers';
import { AIR, linear, texture, type Air } from './air';
import { blot } from './shadow';

/** One clip of one person: its first row among all, how many, how fast. */
export interface ClipRows {
  first: number;
  frames: number;
  fps: number;
  metres: number;
}

/** For every person the clips, in the order of `CLIPS`. */
export function clipTable(head: PassersHead): ClipRows[][] {
  let first = 0;
  return head.people.map(({ clips }) => clips.map(([, frames, fps, metres]) => {
    const one = { first, frames, fps, metres };
    first += frames;
    return one;
  }));
}

/** Which two frames, and how far from the first to the second. */
export function frameOf({ first, frames, fps, metres }: ClipRows, seconds: number, way: number, out: number[]): number[] {
  const f = (metres > 0 ? (way / metres) * frames : seconds * fps) % frames;
  const i = Math.floor(f);
  out[0] = first + i;
  out[1] = first + ((i + 1) % frames);
  out[2] = f - i;
  return out;
}

/** Every joint in every frame, as the three rows of a matrix. */
export function boneRows({ head, tables }: Pack<PassersHead>): Float32Array {
  const { joints, people } = head;
  const total = people.reduce((n, p) => n + p.clips.reduce((k, c) => k + c[1], 0), 0);
  const out = new Float32Array(total * joints * 12);
  const e = new Array<number>(16).fill(0);
  const pose = new Float32Array(joints * 7);
  let at = 0;
  people.forEach(({ clips }, i) => {
    for (const [name, frames] of clips) {
      const data = columns(tables[`${i}:${name}`], frames);
      for (let f = 0; f < frames; f++) {
        for (let j = 0; j < pose.length; j += 7) {
          const o = f * pose.length + j;
          const l = Math.hypot(data[o], data[o + 1], data[o + 2], data[o + 3]) || 1;
          for (let k = 0; k < 4; k++) pose[j + k] = data[o + k] / l;
          for (let k = 4; k < 7; k++) pose[j + k] = data[o + k] / 8192;
        }
        for (let n = 0; n < joints; n++, at += 12) {
          toMatrix(pose, n, e);
          for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[at + r * 4 + c] = e[c * 4 + r];
        }
      }
    }
  });
  return out;
}

/** Frames side by side in the picture of the bones. */
const ACROSS = 16;
const GREY = new Vector3(0.3, 0.6, 0.1);
/** Those in full, by detail, and how near they have to be; how far one sees the others, and how many. */
const [FULL, FULL_FAR] = [[0, 6, 10], 13];
const [SEEN, MOST] = [[60, 85, 110], [34, 60, 90]];
/** Whose shadow follows their shape. */
const [CAST, CAST_FAR] = [14, 13];
const DARK_FAR = 24;
const FADE = 0.28;

/** Numbers for each of them: where and which way; two frames with their mix and what is left of the old movement; two frames of that; road; colour and size. */
class Crew {
  readonly geometry = new InstancedBufferGeometry();
  readonly place: InstancedBufferAttribute;
  readonly now: InstancedBufferAttribute;
  readonly old: InstancedBufferAttribute;
  readonly wear: InstancedBufferAttribute;
  readonly road: InstancedBufferAttribute;
  n = 0;

  constructor(raw: Raw, readonly most: number) {
    const { nv, data } = raw;
    const joint = new Uint8Array(nv * 4);
    const share = new Uint8Array(nv * 4);
    for (let i = 0; i < nv; i++) {
      const d = data!.subarray(i * 7, i * 7 + 7);
      joint.set([d[1], d[2], d[3], d[0]], i * 4);
      share.set([d[4], d[5], d[6], 0], i * 4);
    }
    const g = this.geometry;
    g.setAttribute('position', new BufferAttribute(raw.position, 3));
    g.setAttribute('normal', new BufferAttribute(raw.normal!, 4, true));
    g.setAttribute('uv', new BufferAttribute(raw.uv!, 2));
    g.setAttribute('joint', new BufferAttribute(joint, 4));
    g.setAttribute('share', new BufferAttribute(share, 4, true));
    g.setIndex(new BufferAttribute(raw.index, 1));
    const each = (name: string, size: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
      g.setAttribute(name, a);
      return a;
    };
    this.place = each('place', 4);
    this.now = each('now', 4);
    this.old = each('old', 4);
    this.wear = each('wear', 4);
    this.road = each('road', 2);
    g.instanceCount = 0;
  }

  /** Takes over number `k` of `from`. */
  copy(from: Crew, k: number): void {
    if (this.n >= this.most) return;
    for (const name of ['place', 'now', 'old', 'wear', 'road'] as const) {
      const [a, b] = [this[name], from[name]];
      const size = a.itemSize;
      for (let c = 0; c < size; c++) a.array[this.n * size + c] = b.array[k * size + c];
    }
    this.n++;
  }

  commit(mesh: Mesh): void {
    mesh.visible = this.n > 0;
    this.geometry.instanceCount = this.n;
    if (this.n) for (const a of [this.place, this.now, this.old, this.wear, this.road]) a.needsUpdate = true;
  }
}

/** Bends somebody the way the frames say. `m[0]` to `m[2]`: rows of the matrix. */
const BONES = /* glsl */ `
  uniform highp sampler2D uBones; uniform float uJoints;
  attribute vec4 place, now, old, wear; attribute vec4 joint, share;
  void add(inout vec4 m[3], float frame, float bone, float much) {
    if (much < 0.004) return;
    ivec2 at = ivec2(int(mod(frame + 0.5, ${ACROSS}.0)) * int(uJoints) * 3 + int(bone + 0.5) * 3, int((frame + 0.5) / ${ACROSS}.0));
    m[0] += texelFetch(uBones, at, 0) * much;
    m[1] += texelFetch(uBones, at + ivec2(1, 0), 0) * much;
    m[2] += texelFetch(uBones, at + ivec2(2, 0), 0) * much;
  }
  void bend(out vec3 p, out vec3 n) {
    vec4 m[3];
    m[0] = m[1] = m[2] = vec4(0.0);
    for (int k = 0; k < 3; k++) {
      float s = share[k], bone = joint[k];
      #ifdef FULL
        add(m, now.x, bone, s * (1.0 - now.z) * (1.0 - now.w));
        add(m, now.y, bone, s * now.z * (1.0 - now.w));
        add(m, old.x, bone, s * (1.0 - old.z) * now.w);
        add(m, old.y, bone, s * old.z * now.w);
      #else
        add(m, now.x, bone, s * (1.0 - now.z));
        add(m, now.y, bone, s * now.z);
      #endif
    }
    vec4 q = vec4(position, 1.0);
    p = vec3(dot(m[0], q), dot(m[1], q), dot(m[2], q)) * wear.w;
    n = vec3(dot(m[0].xyz, normal), dot(m[1].xyz, normal), dot(m[2].xyz, normal));
    // The phone is in the hand of those who look at it.
    if (joint.w > 0.5 && old.w < 0.5) p = vec3(0.0);
    float c = cos(place.w), s = sin(place.w);
    p = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s) + place.xyz;
    n = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
  }
`;

function clothes(air: Air, bones: Texture, joints: number, map: Texture, relief: Texture, how: { night: boolean; full: boolean }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, uBones: { value: bones }, uJoints: { value: joints }, uMap: { value: map }, uRelief: { value: relief } },
    defines: { ...(how.night ? { NIGHT: 1 } : {}), ...(how.full ? { FULL: 1 } : {}) },
    side: how.full ? DoubleSide : FrontSide,
    vertexShader: /* glsl */ `
      ${AIR}
      ${BONES}
      attribute vec2 road;
      varying vec2 vUv; varying vec3 vN, vP; flat varying vec3 vDyed, vFall;
      void main() {
        vec3 p, n;
        bend(p, n);
        vUv = uv; vN = n; vP = p; vDyed = wear.rgb;
        vFall = lightOn(road, 1.5);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${AIR}
      uniform sampler2D uMap, uRelief;
      varying vec2 vUv; varying vec3 vN, vP; flat varying vec3 vDyed, vFall;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
        if (!gl_FrontFacing) n = -n;
        vec3 r = texture2D(uRelief, vUv).xyz;
        #ifdef FULL
          vec3 p1 = dFdx(vP), p2 = dFdy(vP);
          vec2 u1 = dFdx(vUv), u2 = dFdy(vUv);
          vec3 a1 = cross(p2, n), a2 = cross(n, p1);
          vec3 across = a1 * u1.x + a2 * u2.x, up = a1 * u1.y + a2 * u2.y;
          float k = inversesqrt(max(max(dot(across, across), dot(up, up)), 1e-20));
          vec2 q = (r.xy * 255.0 - 127.5) / 127.5;
          n = normalize(across * k * q.x + up * k * q.y + n * sqrt(max(0.05, 1.0 - dot(q, q))));
        #endif
        vec3 c = mix(t.rgb, dot(t.rgb, vec3(0.3, 0.6, 0.1)) * vDyed, t.a);
        float open = r.z, nv = max(dot(n, v), 0.0);
        #ifdef NIGHT
          // Lamps and windows from all sides, most of it from above.
          vec3 amb = mix(vFall * 0.55 + uSky, vFall * 1.05 + uSky, n.y * 0.5 + 0.5) + vec3(0.16, 0.115, 0.095);
          vec3 sun = vec3(0.0);
          float nl = 0.0;
        #else
          // How much of what falls on the ground there is sun.
          float bright = clamp((dot(vFall, vec3(0.333)) - dot(uSky, vec3(0.26))) / max(dot(uSunCol, vec3(0.333)) * max(uSun.y, 0.05), 0.01), 0.0, 1.0);
          vec3 sun = uSunCol * bright;
          float nl = max(dot(n, uSun), 0.0);
          vec3 amb = mix(uSky * 0.66, uSky, max(n.y, 0.0)) * mix(0.62, 1.0, bright);
          amb = mix(amb, (uSky + sun * max(uSun.y, 0.0)) * 0.24, max(-n.y, 0.0));
        #endif
        float shade = smoothstep(0.04, 0.55, open);
        vec3 lit = c * (amb * open + sun * nl * shade);
        lit += c * (amb + sun * 0.25) * pow(1.0 - nv, 3.0) * 0.30 * open;
        gl_FragColor = film(haze(lit, vP));
      }`,
  });
}

function cast(air: Air, bones: Texture, joints: number, floor: { value: number }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...air, uBones: { value: bones }, uJoints: { value: joints }, uFloor: floor },
    vertexShader: /* glsl */ `
      uniform vec3 uSun;
      ${BONES}
      void main() {
        vec3 p, n;
        bend(p, n);
        p -= uSun * max(0.0, p.y - place.y) / max(uSun.y, 0.16);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); }',
    depthTest: false, depthWrite: false, side: DoubleSide,
  });
}

const spot = new Matrix4();
const look = new Vector3();

/** Draws everybody on the pavement: those close by in full, the others with a fifth of the triangles, one call for each person and level. */
export class PassersView {
  readonly group = new Group();
  private readonly full: { crew: Crew; mesh: Mesh }[] = [];
  private readonly plain: { crew: Crew; mesh: Mesh }[] = [];
  private readonly casts: { crew: Crew; mesh: Mesh }[] = [];
  private readonly dark: InstancedMesh;
  private readonly table: ClipRows[][];
  private readonly dyes: Float32Array[];
  private readonly own: { dispose(): void }[] = [];
  private readonly frame = [0, 0, 0];
  /** Metres to the farthest that is drawn in full; closes in when there are too many. */
  private near = FULL_FAR;
  private reach: number;
  /** Drawn in the last picture. */
  drawn = 0;

  /** `above`: the scene of the shadows. */
  constructor(private readonly passers: Shown, art: PassersArt, air: Air, private readonly above: Scene, private readonly how: { night: boolean; detail: number; sharp: number }) {
    const { pack, colour, relief } = art;
    const { joints, people } = pack.head;
    const { night, detail, sharp } = how;
    const keep = <T extends { dispose(): void }>(it: T): T => {
      this.own.push(it);
      return it;
    };
    this.table = clipTable(pack.head);
    this.reach = SEEN[detail];
    const rows = boneRows(pack);
    const width = ACROSS * joints * 3;
    const high = Math.ceil(rows.length / 4 / width);
    const texels = new Float32Array(width * high * 4);
    texels.set(rows);
    const bones = keep(new DataTexture(texels, width, high, RGBAFormat, FloatType));
    bones.minFilter = bones.magFilter = NearestFilter;
    bones.needsUpdate = true;
    const [map, folds] = [keep(texture(colour, { sharp: Math.min(sharp, 4) })), keep(texture(relief, { data: true, sharp: 2 }))];
    this.dyes = people.map(({ dyes }) => Float32Array.from(dyes.flatMap((c) => linear(c).divideScalar(Math.max(0.004, linear(dyes[0]).dot(GREY))).toArray())));
    const [fine, coarse, dark] = [keep(clothes(air, bones, joints, map, folds, { night, full: true })), keep(clothes(air, bones, joints, map, folds, { night, full: false })), keep(cast(air, bones, joints, { value: 0 }))];
    const level = (into: { crew: Crew; mesh: Mesh }[], name: string, material: ShaderMaterial, most: number, scene: Group | Scene): void => people.forEach((_, i) => {
      const crew = new Crew(pack.meshes.get(`${i}:${name}`)!, most);
      const mesh = new Mesh(keep(crew.geometry), material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      into.push({ crew, mesh });
    });
    if (detail > 0) level(this.full, 'near', fine, FULL[detail], this.group);
    level(this.plain, 'far', coarse, MOST[detail], this.group);
    if (detail > 0 && !night) level(this.casts, 'far', dark, CAST, above);
    this.dark = new InstancedMesh(keep(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), keep(blot('float k = smoothstep(1.0, 0.1, length(vUv)); gl_FragColor = vec4(k * 0.25, k * 0.62, 0.0, 1.0);')), 96);
    this.dark.instanceMatrix.setUsage(DynamicDrawUsage);
    this.dark.frustumCulled = false;
    above.add(this.dark);
  }

  /** `time` in seconds, the clock of `Passers.step`. `share`: how much of the usual view is shown. */
  update(time: number, camera: PerspectiveCamera, share = 1): void {
    const { passers: p, table, dyes, frame, full, plain, casts, dark, how: { detail } } = this;
    camera.getWorldDirection(look);
    const { x: ex, y: ey, z: ez } = camera.position;
    const wide = Math.cos(Math.min(1.5, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.aspect)) + 0.12));
    for (const { crew } of full) crew.n = 0;
    for (const { crew } of plain) crew.n = 0;
    for (const { crew } of casts) crew.n = 0;
    let [close, shades, all] = [0, 0, 0];
    const reach = this.reach * share;
    for (let k = 0; k < p.active; k++) {
      const i = p.list[k];
      const [dx, dy, dz] = [p.x[i] - ex, p.y[i] + 0.9 - ey, p.z[i] - ez];
      const far = Math.hypot(dx, dy, dz);
      // Nobody is looked at from inside of their head.
      if (far > reach || (dx * dx + dz * dz < 0.42 && dy > -1.1)) continue;
      const kind = p.kind[i];
      const casting = casts.length > 0 && p.far[i] < CAST_FAR;
      if (p.far[i] < DARK_FAR && shades < 96) dark.setMatrixAt(shades++, spot.makeScale(0.95, 1, 0.95).setPosition(p.x[i], 0, p.z[i]));
      const seen = far < 2.5 || dx * look.x + dy * look.y + dz * look.z > far * wide - 1.3;
      if (!seen && !casting) continue;
      const fine = seen && detail > 0 && far < this.near;
      const crew = (fine ? full : plain)[kind].crew;
      if (crew.n >= crew.most) continue;
      const n = crew.n++;
      const { place, now, old: before, wear, road } = crew;
      place.setXYZW(n, p.x[i], p.y[i], p.z[i], p.yaw[i]);
      frameOf(table[kind][p.clip[i]], time + p.beat[i], p.way[i], frame);
      const fade = Math.max(0, 1 - (time - p.since[i]) / FADE);
      now.setXYZW(n, frame[0], frame[1], frame[2], fine ? fade * fade * (3 - 2 * fade) : 0);
      const phone = CLIPS[p.clip[i]] === 'phone' ? 1 : 0;
      if (fine && fade > 0) frameOf(table[kind][p.was[i]], time + p.beat[i], p.way[i], frame);
      before.setXYZW(n, frame[0], frame[1], frame[2], phone);
      const c = p.dye[i] * 3;
      const d = dyes[kind];
      wear.setXYZW(n, d[c] ?? 1, d[c + 1] ?? 1, d[c + 2] ?? 1, p.tall[i]);
      road.setXY(n, p.s[i], p.d[i]);
      if (casting) casts[kind].crew.copy(crew, n);
      if (!seen) crew.n--;
      else {
        all++;
        if (fine) close++;
      }
    }
    // A few more or fewer in full, never a jump.
    if (close > FULL[detail]) this.near = Math.max(3, this.near * 0.97);
    else if (close < FULL[detail] - 1) this.near = Math.min(FULL_FAR, this.near * 1.01);
    for (const { crew, mesh } of full) crew.commit(mesh);
    for (const { crew, mesh } of plain) crew.commit(mesh);
    for (const { crew, mesh } of casts) crew.commit(mesh);
    dark.count = shades;
    dark.instanceMatrix.needsUpdate = true;
    this.drawn = all;
  }

  dispose(): void {
    this.above.remove(this.dark, ...this.casts.map((c) => c.mesh));
    this.dark.dispose();
    for (const it of this.own) it.dispose();
  }
}
