import { BufferAttribute, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, type BufferGeometry, type Texture } from 'three';
import { rng } from '../sim/math';
import { AIR, type Air } from './air';

/** Metres from the player within which grass stands up; a cell is so many metres wide. */
export const REACH = 17;
const CELL = 8;
const key = (i: number, j: number): number => i * 65_536 + j;

/** Triangles something grows on: nine numbers for its corners, six for metres along and beside the road, how green, and a colour where the land has one of its own. */
interface Land {
  size: number;
  at: Float32Array;
  road: Float32Array;
  green: Float32Array;
  tone: Float32Array;
  cells: Map<number, number[]>;
}

/** `beds`: road and land of a street, as `ground` draws them. `slopes`: land in the mountains, as `hills` does. */
export function turfOf(beds: readonly BufferGeometry[], slopes: readonly BufferGeometry[]): Land {
  const found: { at: number[]; road: number[]; green: number; tone: number[] }[] = [];
  const read = (g: BufferGeometry, grown: (v: readonly number[]) => { green: number; tone: number[] } | null): void => {
    const [index, position, road] = [g.getIndex()!, g.getAttribute('position'), g.getAttribute('road')];
    for (let f = 0; f < index.count; f += 3) {
      const v = [index.getX(f), index.getX(f + 1), index.getX(f + 2)];
      const soil = grown(v);
      if (!soil) continue;
      const at = v.flatMap((i) => [position.getX(i), position.getY(i), position.getZ(i)]);
      const area = (at[3] - at[0]) * (at[8] - at[2]) - (at[6] - at[0]) * (at[5] - at[2]);
      if (Math.abs(area) > 0.01) found.push({ at, road: v.flatMap((i) => [road.getX(i), road.getY(i)]), ...soil });
    }
  };
  for (const g of beds) {
    const [road, way] = [g.getAttribute('road'), g.getAttribute('way')];
    read(g, (v) => {
      const green = v.reduce((sum, i) => sum + (road.getW(i) - 3) / 0.9, 0) / 3;
      return green > 0.15 && v.every((i) => road.getW(i) > 2.5 && way.getZ(i) < 0.5) ? { green, tone: [-1, 0, 0] } : null;
    });
  }
  for (const g of slopes) {
    const [look, more, road] = [g.getAttribute('look'), g.getAttribute('more'), g.getAttribute('road')];
    read(g, (v) => {
      const mean = (of: (i: number) => number): number => (of(v[0]) + of(v[1]) + of(v[2])) / 3;
      // Neither rock nor rice, and close enough to the road for somebody to come there.
      const green = 1 - mean((i) => look.getW(i)) - mean((i) => more.getX(i));
      return green > 0.5 && v.some((i) => Math.abs(road.getY(i)) < 45) ? { green: 1, tone: [mean((i) => look.getX(i)) ** 2, mean((i) => look.getY(i)) ** 2, mean((i) => look.getZ(i)) ** 2] } : null;
    });
  }
  const cells = new Map<number, number[]>();
  found.forEach(({ at }, n) => {
    const [x0, x1] = [Math.min(at[0], at[3], at[6]), Math.max(at[0], at[3], at[6])];
    const [z0, z1] = [Math.min(at[2], at[5], at[8]), Math.max(at[2], at[5], at[8])];
    if (x1 - x0 > 400 || z1 - z0 > 400) return; // the plain at the end of the world
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const there = cells.get(key(i, j));
        if (there) there.push(n);
        else cells.set(key(i, j), [n]);
      }
    }
  });
  const flat = (of: (one: (typeof found)[number]) => number[]): Float32Array => Float32Array.from(found.flatMap(of));
  return { size: found.length, at: flat((q) => q.at), road: flat((q) => q.road), green: flat((q) => [q.green]), tone: flat((q) => q.tone), cells };
}

/** Tufts round one place, always the same ones. */
export class Turf {
  /** x, y, z and which way it is turned; metres along and beside the road, how green; its colour or -1. */
  readonly root: Float32Array;
  readonly soil: Float32Array;
  readonly tone: Float32Array;
  count = 0;
  private readonly most: number;

  /** `gap`: metres from one tuft to the next. */
  constructor(private readonly land: Land, private readonly gap: number) {
    const wide = Math.ceil(REACH / CELL) * 2 + 1;
    this.most = land.size ? Math.ceil(((wide * CELL) / gap) ** 2) : 0;
    this.root = new Float32Array(this.most * 4);
    this.soil = new Float32Array(this.most * 3);
    this.tone = new Float32Array(this.most * 3);
  }

  fill(x: number, z: number): void {
    this.count = 0;
    const far = Math.ceil(REACH / CELL);
    const [ci, cj] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let i = ci - far; i <= ci + far; i++) for (let j = cj - far; j <= cj + far; j++) this.sow(i, j, x, z);
  }

  private sow(i: number, j: number, ex: number, ez: number): void {
    const { land: { at, road, green, tone, cells }, gap, root, soil } = this;
    const all = cells.get(key(i, j));
    if (!all) return;
    const random = rng(key(i, j) + 77);
    const n = Math.round(CELL / gap);
    for (let q = 0; q < n * n; q++) {
      const x = (i + ((q % n) + random()) / n) * CELL;
      const z = (j + (Math.floor(q / n) + random()) / n) * CELL;
      const turn = random() * 6.283;
      if ((x - ex) ** 2 + (z - ez) ** 2 > (REACH + 6) ** 2) continue;
      for (const f of all) {
        const o = f * 9;
        const [ax, az] = [at[o + 3] - at[o], at[o + 5] - at[o + 2]];
        const [bx, bz] = [at[o + 6] - at[o], at[o + 8] - at[o + 2]];
        const area = ax * bz - bx * az;
        const u = ((x - at[o]) * bz - bx * (z - at[o + 2])) / area;
        const v = (ax * (z - at[o + 2]) - (x - at[o]) * az) / area;
        if (u < 0 || v < 0 || u + v > 1 || this.count >= this.most) continue;
        const k = this.count++;
        const w = 1 - u - v;
        root[k * 4] = x;
        root[k * 4 + 1] = at[o + 1] * w + at[o + 4] * u + at[o + 7] * v;
        root[k * 4 + 2] = z;
        root[k * 4 + 3] = turn;
        soil[k * 3] = road[f * 6] * w + road[f * 6 + 2] * u + road[f * 6 + 4] * v;
        soil[k * 3 + 1] = road[f * 6 + 1] * w + road[f * 6 + 3] * u + road[f * 6 + 5] * v;
        soil[k * 3 + 2] = green[f];
        for (let c = 0; c < 3; c++) this.tone[k * 3 + c] = tone[f * 3 + c];
        break;
      }
    }
  }
}

/** One tuft: thin leaves that lean outwards. Height is 1. */
function tuft(leaves: number): { position: Float32Array; index: Uint16Array } {
  const random = rng(5);
  const position = new Float32Array(leaves * 9);
  for (let n = 0; n < leaves; n++) {
    const a = (n / leaves) * 6.283 + random();
    const [x, z] = [Math.cos(a) * 0.17 * random(), Math.sin(a) * 0.17 * random()];
    const b = random() * 6.283;
    const [wx, wz] = [Math.cos(b) * 0.013, Math.sin(b) * 0.013];
    const lean = 0.05 + random() * 0.14;
    position.set([x - wx, 0, z - wz, x + wx, 0, z + wz, x + Math.cos(a) * lean, 0.55 + 0.45 * random(), z + Math.sin(a) * lean], n * 9);
  }
  return { position, index: Uint16Array.from({ length: leaves * 3 }, (_, i) => i) };
}

/** Grass that stands up round somebody on foot, in the colours and the light of the land under it. */
export class Grass {
  readonly mesh: Mesh;
  private readonly turf: Turf;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly material: ShaderMaterial;
  private readonly each: InstancedBufferAttribute[];
  private at = '';

  constructor(land: Land, air: Air, pictures: { land: Texture; wear: Texture }, { fine }: { fine: boolean }) {
    this.turf = new Turf(land, fine ? 0.30 : 0.42);
    const { position, index } = tuft(fine ? 9 : 7);
    const g = this.geometry;
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setIndex(new BufferAttribute(index, 1));
    this.each = ([['root', 4], ['soil', 3], ['tone', 3]] as const).map(([name, size]) => {
      const a = new InstancedBufferAttribute(this.turf[name], size).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
      g.setAttribute(name, a);
      return a;
    });
    g.instanceCount = 0;
    this.material = new ShaderMaterial({
      uniforms: { ...air, land: { value: pictures.land }, wear: { value: pictures.wear }, uTime: { value: 0 } },
      side: DoubleSide,
      vertexShader: /* glsl */ `
        ${AIR}
        uniform sampler2D land, wear; uniform float uTime;
        attribute vec4 root; attribute vec3 soil, tone;
        varying vec3 vC, vP;
        void main() {
          vec3 w = textureLod(wear, soil.yx / 37.0, 1.0).rgb;
          float grown = tone.r < 0.0 ? smoothstep(0.40, 0.66, soil.z + (w.g - 0.5) * 0.9 + (w.r - 0.5) * 0.6) : soil.z;
          float far = distance(cameraPosition, root.xyz), luck = fract(root.w * 7.31);
          // Nobody mows a mountain.
          float high = (0.10 + 0.20 * luck * luck * (0.5 + w.g)) * (tone.r < 0.0 ? 1.0 : 2.1) * grown * (1.0 - smoothstep(${(REACH * 0.55).toFixed(1)}, ${REACH.toFixed(1)}, far));
          float c = cos(root.w), s = sin(root.w), up = position.y;
          vec3 p = vec3(position.x * c + position.z * s, 0.0, position.z * c - position.x * s) * (0.8 + 0.05 * far);
          // Wind goes over it in waves.
          float sway = sin(uTime * 1.7 + root.x * 0.55 + root.z * 0.35) + 0.5 * sin(uTime * 3.9 + root.w * 3.0);
          p.xz += vec2(0.8, 0.45) * sway * 0.16 * up * up * high;
          p.y = up * high - 0.01;
          vP = root.xyz + p;
          vec3 own = tone.r < 0.0 ? textureLod(land, soil.xy / 4.0, 3.0).rgb * (0.74 + 0.52 * w.r) : tone;
          own *= mix(vec3(1.0), mix(vec3(0.72, 0.92, 0.60), vec3(1.42, 1.18, 0.85), luck), 0.6);
          vec3 l = lightOn(soil.xy, 1.0);
          float open = smoothstep(uRoad.z - 6.0, uRoad.z - 1.0, abs(soil.y));
          l = mix(l, uSky * 0.78 + uSunCol * max(uSun.y, 0.0) * (0.42 + 0.60 * w.r), open);
          vC = own * l * (0.42 + 1.25 * up);
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
          if (high < 0.012) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR}
        varying vec3 vC, vP;
        void main() { gl_FragColor = film(haze(vC, vP)); }`,
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** `x`, `z`: the player. New grass only every few metres. */
  update(time: number, x: number, z: number): void {
    this.material.uniforms.uTime.value = time;
    const at = `${Math.round(x / 4)}|${Math.round(z / 4)}`;
    if (at === this.at) return;
    this.at = at;
    this.turf.fill(x, z);
    this.geometry.instanceCount = this.turf.count;
    this.mesh.visible = this.turf.count > 0;
    for (const a of this.each) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.turf.count * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
