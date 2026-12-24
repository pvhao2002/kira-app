import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Points,
  ShaderMaterial, UniformsLib, UniformsUtils, type Material, type Object3D, type Texture,
} from 'three';
import { clamp, lerp, rng, smoothstep } from '../sim/math';
import type { MapDef, Track } from '../sim/track';
import { Kit, Panels, rgb, type V } from './kit';
import { signTexture, signUv, SIGNS, spotTexture, windowTexture } from './textures';

/** Metres of road per sector. A sector is what the camera culls. */
const SECTOR = 180;
const CELL = 8;
const MARGIN = 230;

/** What a theme knows about a point when it shapes the land. */
export interface Lie {
  x: number;
  z: number;
  /** Metres beyond the edge of the nearest road on the ground, and the height of that road. */
  away: number;
  road: number;
  /** 1 when the point is on the left of that road (the inside of most laps), -1 on the right. */
  inside: number;
  /** Metres beyond the edge of the nearest bridge; large when there is none. */
  bridge: number;
  /** Smooth surface through all roads nearby. */
  base: number;
}

function hash(x: number, z: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise, 0 to 1, features about `size` metres wide. */
export function noise(x: number, z: number, size: number): number {
  const fx = x / size;
  const fz = z / size;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const u = smoothstep(0, 1, fx - ix);
  const v = smoothstep(0, 1, fz - iz);
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), u), lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v);
}

interface Sector {
  solid: Kit;
  glow: Kit;
}

/**
 * The building site of one map: knows the road and the lie of the land, hands out kits per sector, and packs everything
 * into as few meshes as possible at the end.
 */
export class Site {
  readonly rand: () => number;
  readonly group = new Group();
  readonly sectors: Sector[];
  /** Runs every frame with the time in seconds. Keep it to a handful of cheap transforms. */
  readonly moving: ((t: number) => void)[] = [];
  private readonly flares: { p: V; size: number; color: number }[] = [];
  /** Few triangles each, so a whole map of them is one draw call instead of one per sector. */
  readonly windows = new Panels();
  private readonly signs = new Panels();
  private readonly pools = new Panels();
  private readonly onBridge: Uint8Array;
  private readonly heights: Float32Array;
  private readonly cols: number;
  private readonly rows: number;
  private readonly x0: number;
  private readonly z0: number;

  constructor(
    readonly def: MapDef,
    readonly track: Track,
    /** Stretches of the lap that stand on pillars, as fractions. */
    readonly bridges: readonly (readonly [from: number, to: number])[],
    private readonly shape: (lie: Lie) => number,
  ) {
    this.rand = rng(def.name.length * 977 + track.n);
    this.sectors = Array.from({ length: Math.round(track.length / SECTOR) }, () => ({
      solid: new Kit(), glow: new Kit(),
    }));
    this.onBridge = Uint8Array.from(track.x, (_, i) => (bridges.some(([a, b]) => i / track.n >= a && i / track.n <= b) ? 1 : 0));

    const xs = [...track.x];
    const zs = [...track.z];
    this.x0 = Math.min(...xs) - MARGIN;
    this.z0 = Math.min(...zs) - MARGIN;
    this.cols = Math.ceil((Math.max(...xs) + MARGIN - this.x0) / CELL) + 1;
    this.rows = Math.ceil((Math.max(...zs) + MARGIN - this.z0) / CELL) + 1;
    this.heights = new Float32Array(this.cols * this.rows);
    this.formLand();
  }

  // --- the road ------------------------------------------------------------------------------------------------------

  index(at: number): number {
    const { n } = this.track;
    return ((Math.round(at * n) % n) + n) % n;
  }

  bridge(i: number): boolean {
    return this.onBridge[i] === 1;
  }

  yaw(i: number): number {
    return Math.atan2(this.track.tx[i], this.track.tz[i]);
  }

  /** `d` metres right of the centre line at sample i, `up` above the road. */
  beside(i: number, d: number, up = 0): V {
    const t = this.track;
    return [t.x[i] - t.tz[i] * d, t.y[i] + up, t.z[i] + t.tx[i] * d];
  }

  sector(i: number): Sector {
    return this.sectors[Math.min(this.sectors.length - 1, Math.floor((i / this.track.n) * this.sectors.length))];
  }

  /** Calls `fn` every `step` metres with the sample index. */
  along(step: number, fn: (i: number, k: number) => void, from = 0, to = 1): void {
    const count = Math.floor(((to - from) * this.track.length) / step);
    for (let k = 0; k < count; k++) fn(this.index(from + ((k + 0.5) * step) / this.track.length), k);
  }

  /** Metres from the edge of the nearest road, whatever its height. Negative on the road. */
  clearance(x: number, z: number): number {
    const t = this.track;
    let best = Infinity;
    for (let i = 0; i < t.n; i += 2) best = Math.min(best, (t.x[i] - x) ** 2 + (t.z[i] - z) ** 2);
    return Math.sqrt(best) - t.hw;
  }

  /** Random spots `min` to `max` metres off the road, `fn` gets the ground there. */
  scatter(count: number, min: number, max: number, fn: (x: number, y: number, z: number, sector: Sector, i: number) => void): void {
    for (let k = 0; k < count; k++) {
      const i = Math.floor(this.rand() * this.track.n);
      const d = (this.rand() < 0.5 ? -1 : 1) * (this.track.hw + min + this.rand() * (max - min));
      const [x, , z] = this.beside(i, d);
      if (this.clearance(x, z) < min) continue;
      fn(x, this.ground(x, z), z, this.sector(i), i);
    }
  }

  // --- the land ------------------------------------------------------------------------------------------------------

  private formLand(): void {
    const t = this.track;
    const lie: Lie = { x: 0, z: 0, away: 0, road: 0, inside: 1, bridge: 0, base: 0 };
    const every = Math.max(1, Math.floor(t.n / 48));
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        lie.x = this.x0 + c * CELL;
        lie.z = this.z0 + r * CELL;
        let near = Infinity;
        let at = 0;
        let nearBridge = Infinity;
        let bridgeAt = 0;
        let weight = 0;
        let sum = 0;
        for (let i = 0; i < t.n; i += 2) {
          const q = (t.x[i] - lie.x) ** 2 + (t.z[i] - lie.z) ** 2;
          if (this.onBridge[i]) {
            if (q < nearBridge) {
              nearBridge = q;
              bridgeAt = i;
            }
          } else {
            if (q < near) {
              near = q;
              at = i;
            }
            if (i % every < 2) {
              const w = 1 / (q * q + 1e4);
              weight += w;
              sum += w * t.y[i];
            }
          }
        }
        lie.away = Math.sqrt(near) - t.hw;
        lie.road = t.y[at];
        lie.inside = (lie.x - t.x[at]) * t.tz[at] - (lie.z - t.z[at]) * t.tx[at] > 0 ? 1 : -1;
        lie.bridge = Math.sqrt(nearBridge) - t.hw;
        lie.base = sum / weight;
        // Level with the road at its shoulder, then whatever the theme wants.
        let h = lerp(lie.road - 0.55, this.shape(lie), smoothstep(5, 44, lie.away));
        if (lie.bridge < 14) h = Math.min(h, t.y[bridgeAt] - 1.2);
        this.heights[r * this.cols + c] = h;
      }
    }
  }

  /** Height of the land at a point, as drawn. */
  ground(x: number, z: number): number {
    const fc = clamp((x - this.x0) / CELL, 0, this.cols - 1.001);
    const fr = clamp((z - this.z0) / CELL, 0, this.rows - 1.001);
    const c = Math.floor(fc);
    const r = Math.floor(fr);
    const u = fc - c;
    const v = fr - r;
    const h = this.heights;
    const at = r * this.cols + c;
    // Same diagonal as the triangles of `land`.
    return u + v < 1
      ? h[at] + (h[at + 1] - h[at]) * u + (h[at + this.cols] - h[at]) * v
      : h[at + this.cols + 1] + (h[at + this.cols] - h[at + this.cols + 1]) * (1 - u) + (h[at + 1] - h[at + this.cols + 1]) * (1 - v);
  }

  /** The land as coloured tiles. `paint` gets height, steepness and a random 0–1 per triangle. */
  land(paint: (h: number, steep: number, x: number, z: number, jitter: number) => number, tiles = 5): Kit[] {
    const kits = Array.from({ length: tiles * tiles }, () => new Kit());
    const h = this.heights;
    for (let r = 0; r + 1 < this.rows; r++) {
      for (let c = 0; c + 1 < this.cols; c++) {
        const kit = kits[Math.floor((r / this.rows) * tiles) * tiles + Math.floor((c / this.cols) * tiles)].raw();
        const x = this.x0 + c * CELL;
        const z = this.z0 + r * CELL;
        const at = r * this.cols + c;
        const corner = (dc: number, dr: number): V => [x + dc * CELL, h[at + dr * this.cols + dc], z + dr * CELL];
        for (const [half, [a, b, d]] of [
          [corner(0, 0), corner(0, 1), corner(1, 0)],
          [corner(1, 0), corner(0, 1), corner(1, 1)],
        ].entries()) {
          const top = Math.max(a[1], b[1], d[1]);
          const steep = (top - Math.min(a[1], b[1], d[1])) / CELL;
          const color = paint((a[1] + b[1] + d[1]) / 3, steep, (a[0] + b[0] + d[0]) / 3, (a[2] + b[2] + d[2]) / 3, hash(c * 2 + half, r));
          kit.tri(a, b, d, color);
        }
      }
    }
    return kits;
  }

  // --- small things that shine -----------------------------------------------------------------------------------------

  flare(p: V, size: number, color: number): void {
    this.flares.push({ p, size, color });
  }

  /** Light falling on the road from above: `d` metres right of the centre line. */
  pool(i: number, d: number, radius: number, color: number): void {
    const t = this.track;
    const lift = 0.04;
    const at = (side: number, along: number): V => {
      const j = (i + Math.round((along * radius) / t.ds) + t.n) % t.n;
      return this.beside(j, clamp(d + side * radius, -t.hw, t.hw), lift);
    };
    const u = (side: number): number => (clamp(d + side * radius, -t.hw, t.hw) - d) / radius / 2 + 0.5;
    // In four pieces lengthwise, so it follows the road over a hump.
    for (let k = 0; k < 4; k++) {
      const [a, b] = [k / 2 - 1, (k + 1) / 2 - 1];
      this.pools.quad(at(-1, a), at(1, a), at(1, b), at(-1, b), [u(-1), k / 4, u(1), (k + 1) / 4], color);
    }
  }

  /** A board with a word on it, facing `yaw`, and its lit version for the night. */
  sign(i: number, p: V, yaw: number, w: number, h: number, board: number, ink: number, word = Math.floor(this.rand() * SIGNS.length)): void {
    const { solid } = this.sector(i);
    const { signs } = this;
    solid.at(p[0], p[1], p[2], yaw).box(0, 0, 0, w, h, 0.18, board, board, true);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    // Seen from the front, the body's right-hand side is on the left.
    const at = (x: number, y: number): V => [p[0] - x * cos + 0.12 * sin, p[1] + h / 2 + y, p[2] + x * sin + 0.12 * cos];
    // Words keep their proportions: a cell of the atlas is twice as wide as it is high.
    const half = Math.min(h * 1.25, w * 0.52);
    signs.quad(at(half, -half / 2), at(-half, -half / 2), at(-half, half / 2), at(half, half / 2), signUv(word), ink);
  }

  // --- packing ---------------------------------------------------------------------------------------------------------

  add(object: Object3D): void {
    this.group.add(object);
  }

  pack(font: string): void {
    const solid = new MeshLambertMaterial({ vertexColors: true });
    const glow = new MeshBasicMaterial({ vertexColors: true });
    const signs = new MeshBasicMaterial({ vertexColors: true, map: signTexture(font), transparent: true, depthWrite: false });
    const windows = new MeshBasicMaterial({ vertexColors: true, map: windowTexture() });
    const put = (g: BufferGeometry | null, m: Material, order = 0): void => {
      if (!g) return;
      const mesh = new Mesh(g, m);
      mesh.name = 'scenery';
      mesh.renderOrder = order;
      this.add(fixed(mesh));
    };
    for (const s of this.sectors) {
      put(s.solid.geometry(), solid);
      put(s.glow.geometry(), glow);
    }
    put(this.windows.geometry(), windows);
    put(this.signs.geometry(), signs, 1);
    const spot = spotTexture();
    put(this.pools.geometry(), new MeshBasicMaterial({
      vertexColors: true, map: spot, blending: AdditiveBlending, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }), 1);
    if (this.flares.length) this.add(fixed(flarePoints(this.flares, spot)));
  }
}

/** Never moves, so its matrix is worked out once. */
export function fixed<T extends Object3D>(o: T): T {
  o.updateMatrix();
  o.matrixAutoUpdate = false;
  return o;
}

function solidGeometry(kit: Kit): BufferGeometry {
  const g = kit.geometry();
  if (!g) throw new Error('empty kit');
  return g;
}

/** A mesh of its own, for the few things that move or are seen from everywhere. */
export const flat = (kit: Kit): Mesh<BufferGeometry, MeshLambertMaterial> =>
  new Mesh(solidGeometry(kit), new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));

export const shining = (kit: Kit): Mesh<BufferGeometry, MeshBasicMaterial> =>
  new Mesh(solidGeometry(kit), new MeshBasicMaterial({ vertexColors: true }));

/** Lamps: soft additive dots, all in one draw call. */
function flarePoints(flares: { p: V; size: number; color: number }[], spot: Texture): Points {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(flares.flatMap((f) => f.p)), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(flares.flatMap((f) => rgb(f.color))), 3));
  g.setAttribute('size', new BufferAttribute(new Float32Array(flares.map((f) => f.size)), 1));
  const m = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { map: { value: null }, scale: { value: 800 } }]),
    vertexShader: `
      attribute float size; attribute vec3 color; uniform float scale; varying vec3 tint;
      #include <fog_pars_vertex>
      void main() {
        tint = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = min(size * scale / -mvPosition.z, 180.0);
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D map; varying vec3 tint;
      #include <fog_pars_fragment>
      void main() {
        float a = texture2D(map, gl_PointCoord).a;
        float haze = 1.0 - smoothstep(fogNear * 0.4, fogFar * 0.7, vFogDepth);
        gl_FragColor = vec4(tint * a * a * haze, 1.0);
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending, depthWrite: false, transparent: true, fog: true,
  });
  m.uniforms.map.value = spot;
  const points = new Points(g, m);
  points.frustumCulled = false;
  points.renderOrder = 3;
  points.name = 'flares';
  return points;
}
