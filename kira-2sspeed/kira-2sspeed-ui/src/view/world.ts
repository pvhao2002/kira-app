import {
  BackSide, BufferAttribute, BufferGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight, Material, Mesh,
  MeshLambertMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry, Texture, type Object3D,
} from 'three';
import type { MapDef, Track } from '../sim/track';
import { mix, tone, type V } from './kit';
import { THEMES, type Theme } from './scenery';
import { fixed, Site } from './site';
import { roadTexture } from './textures';

export interface World {
  group: Group;
  fog: Fog;
  /** Straight-down light level, for tinting cars and smoke. */
  night: boolean;
  /** Moves the sky with the camera and whatever turns or floats. */
  update(seconds: number, camera: { x: number; y: number; z: number }): void;
  dispose(): void;
}

/** Also used by the plates in the interface; `main.ts` waits for it before the first sign is painted. */
export const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';

/** Builds a whole map from its data. Everything is made here, so the only download is this code. */
export function buildWorld(def: MapDef, track: Track, detail: number): World {
  const theme = THEMES[def.theme];
  const site = new Site(def, track, theme.bridges, theme.shape);
  layRoad(site, theme);
  raiseWalls(site, theme);
  layLand(site, theme);
  startLine(site, theme);
  boostPads(site, theme);
  theme.build(site, detail);
  site.pack(FONT);

  const sky = buildSky(theme);
  site.add(sky);
  const sun = new DirectionalLight(theme.light.sun, theme.light.strength * Math.PI);
  sun.position.set(...theme.light.from).multiplyScalar(100);
  site.add(fixed(sun));
  site.add(fixed(new HemisphereLight(theme.light.sky, theme.light.ground, theme.light.ambient * Math.PI)));

  const fog = new Fog(theme.fog.color, theme.fog.near, theme.fog.far);
  const parts = site.group.children.filter((o): o is Mesh => ['road', 'land', 'scenery'].includes(o.name));
  return {
    group: site.group,
    fog,
    night: theme.night === true,
    update(seconds, camera) {
      sky.position.set(camera.x, 0, camera.z);
      sky.updateMatrix();
      sky.updateMatrixWorld();
      for (const move of site.moving) move(seconds);
      // What the fog has swallowed need not be drawn.
      for (const part of parts) {
        const { center, radius } = part.geometry.boundingSphere!;
        part.visible = Math.hypot(center.x - camera.x, center.z - camera.z) - radius < fog.far;
      }
    },
    dispose() {
      disposeAll(site.group);
    },
  };
}

/** Frees every geometry, material and texture under `root`. */
export function disposeAll(root: Object3D): void {
  root.traverse((o) => {
    const mesh = o as Partial<Mesh>;
    mesh.geometry?.dispose();
    for (const m of [mesh.material ?? []].flat() as Material[]) {
      for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
      const { uniforms } = m as ShaderMaterial;
      if (uniforms) for (const u of Object.values(uniforms)) if (u.value instanceof Texture) u.value.dispose();
      m.dispose();
    }
  });
}

function layRoad(site: Site, theme: Theme): void {
  const t = site.track;
  const map = roadTexture(theme.road, t.hw * 2);
  const material = new MeshLambertMaterial({ map });
  if (theme.road.neon) {
    material.emissive = new Color(0xffffff);
    material.emissiveMap = map;
    material.emissiveIntensity = 0.55;
  }
  const count = site.sectors.length;
  const repeat = Math.round(t.length / 16);
  for (let q = 0; q < count; q++) {
    const from = Math.floor((q * t.n) / count);
    const to = Math.floor(((q + 1) * t.n) / count);
    const rows = to - from + 1;
    const position = new Float32Array(rows * 6);
    const normal = new Float32Array(rows * 6);
    const uv = new Float32Array(rows * 4);
    const index: number[] = [];
    for (let r = 0; r < rows; r++) {
      const i = (from + r) % t.n;
      position.set([...site.beside(i, -t.hw), ...site.beside(i, t.hw)], r * 6);
      const slope = (t.y[(i + 1) % t.n] - t.y[(i - 1 + t.n) % t.n]) / (2 * t.ds);
      const up = [-t.tx[i] * slope, 1, -t.tz[i] * slope];
      normal.set([...up, ...up], r * 6);
      const v = ((from + r) / t.n) * repeat;
      uv.set([0, v, 1, v], r * 4);
      if (r > 0) index.push(r * 2 - 2, r * 2 - 1, r * 2 + 1, r * 2 - 2, r * 2 + 1, r * 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeBoundingSphere();
    const mesh = new Mesh(g, material);
    mesh.name = 'road';
    site.add(fixed(mesh));
  }
}

/** Both edges of the road: a wall to lean on, and the bank or the deck below it. */
function raiseWalls(site: Site, theme: Theme): void {
  const t = site.track;
  const step = 2;
  for (let i = 0; i < t.n; i += step) {
    const j = (i + step) % t.n;
    const { solid, glow } = site.sector(i);
    solid.raw();
    glow.raw();
    const onBridge = site.bridge(i) || site.bridge(j);
    for (const side of [-1, 1]) {
      const look = theme.wall(i / step, side, t.k[i]);
      const a = side * t.hw;
      const b = side * (t.hw + 0.7);
      const put = (d0: number, h0: number, d1: number, h1: number, color: number, top = color, kit = solid): void => {
        const p = [site.beside(i, d0, h0), site.beside(j, d0, h0), site.beside(j, d1, h1), site.beside(i, d1, h1)] as const;
        if (side > 0) kit.quad(p[1], p[0], p[3], p[2], color, top);
        else kit.quad(p[0], p[1], p[2], p[3], color, top);
      };
      put(a, 0, a, look.height, tone(look.color, 0.8), look.color);
      put(a, look.height, b, look.height, look.top);
      put(b, look.height, b, onBridge ? -1.1 : -4, tone(look.color, 0.8), onBridge ? look.color : theme.bank);
      if (look.light !== undefined) put(a - side * 0.02, look.height * 0.62, a - side * 0.02, look.height * 0.86, look.light, look.light, glow);
    }
    if (onBridge) {
      const w = t.hw + 0.7;
      solid.quad(site.beside(i, w, -1.1), site.beside(i, -w, -1.1), site.beside(j, -w, -1.1), site.beside(j, w, -1.1), tone(theme.bank, 0.6));
    }
  }
  // Pillars where the road leaves the ground.
  site.along(26, (i) => {
    if (!site.bridge(i)) return;
    const [x, y, z] = site.beside(i, 0);
    const foot = Math.min(site.ground(x, z), theme.water?.y ?? Infinity) - 1;
    const tall = y - 1.1 - foot;
    if (tall < 1.5) return;
    for (const d of [-t.hw * 0.6, t.hw * 0.6]) {
      const [px, , pz] = site.beside(i, d);
      if (site.track.pads.length && underRoad(site, i, px, pz)) continue;
      site.sector(i).solid.at(px, foot, pz, site.yaw(i)).box(0, 0, 0, 1.8, tall, 1.8, theme.bank);
    }
  });
}

/** Another stretch of road passes below this point of a bridge. */
function underRoad(site: Site, bridge: number, x: number, z: number): boolean {
  const t = site.track;
  for (let i = 0; i < t.n; i += 2) {
    const lap = Math.min(Math.abs(i - bridge), t.n - Math.abs(i - bridge)) * t.ds;
    if (lap > 60 && Math.hypot(t.x[i] - x, t.z[i] - z) < t.hw + 2.5) return true;
  }
  return false;
}

function layLand(site: Site, theme: Theme): void {
  const material = new MeshLambertMaterial({ vertexColors: true });
  for (const kit of site.land(theme.paint)) {
    const g = kit.geometry();
    if (!g) continue;
    const mesh = new Mesh(g, material);
    mesh.name = 'land';
    site.add(fixed(mesh));
  }
  if (!theme.water) return;
  const { y, color, shine } = theme.water;
  const g = new PlaneGeometry(2600, 2600, 1, 1).rotateX(-Math.PI / 2);
  const water = new Mesh(g, waterMaterial(color, shine));
  water.name = 'water';
  water.position.y = y;
  site.moving.push((t) => {
    (water.material as ShaderMaterial).uniforms.time.value = t;
  });
  site.add(fixed(water));
}

/** Flat water with drifting glints; cheap enough to fill the screen. */
function waterMaterial(color: number, shine: number): ShaderMaterial {
  const m = new ShaderMaterial({
    uniforms: {
      time: { value: 0 }, deep: { value: new Color(color) }, light: { value: new Color(shine) },
      fogColor: { value: new Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 },
    },
    vertexShader: `
      varying vec2 at; varying float depth;
      void main() {
        at = position.xz;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        depth = -p.z;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float time; uniform vec3 deep; uniform vec3 light; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
      varying vec2 at; varying float depth;
      void main() {
        vec2 p = at * 0.11;
        float w = sin(p.x * 1.3 + time * 0.7 + sin(p.y * 0.9)) + sin(p.y * 1.7 - time * 0.9 + sin(p.x * 1.1 + time * 0.3));
        w += 0.6 * sin((p.x + p.y) * 3.1 + time * 1.3);
        float glint = smoothstep(1.55, 2.3, w) * (1.0 - smoothstep(60.0, 260.0, depth));
        float mixed = 0.12 * w * (1.0 - smoothstep(80.0, 400.0, depth)) + 0.14 + glint * 0.55;
        vec3 c = mix(deep, light, clamp(mixed, 0.0, 1.0));
        gl_FragColor = vec4(mix(c, fogColor, smoothstep(fogNear, fogFar, depth)), 1.0);
        #include <colorspace_fragment>
      }`,
    fog: true,
  });
  return m;
}

/** Arch, banner and chequered line. */
function startLine(site: Site, theme: Theme): void {
  const t = site.track;
  const { solid, glow } = site.sector(0);
  const w = t.hw;
  const yaw = site.yaw(0);
  const cells = Math.round(w * 2);
  solid.raw();
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < cells; c++) {
      const d0 = -w + (c * 2 * w) / cells;
      const d1 = d0 + (2 * w) / cells;
      const p = (d: number, along: number): V => {
        const [x, y, z] = site.beside(0, d, 0.03);
        return [x + t.tx[0] * along, y, z + t.tz[0] * along];
      };
      const a = r * 0.9 - 1.35;
      solid.quad(p(d0, a), p(d1, a), p(d1, a + 0.9), p(d0, a + 0.9), (r + c) % 2 ? 0xf4f4f0 : 0x16171c);
    }
  }
  const [x, y, z] = site.beside(0, 0);
  solid.at(x, y, z, yaw);
  for (const d of [-w - 1.2, w + 1.2]) solid.box(d, -2, 0, 1.3, 11.4, 1.3, theme.gate);
  solid.box(0, 7.2, 0, 2 * w + 3.6, 2.4, 0.9, theme.gate, theme.gate, true);
  for (let c = 0; c < cells; c++) {
    solid.box(-w + (c + 0.5) * ((2 * w) / cells), 6.7, 0, (2 * w) / cells, 0.5, 0.95, c % 2 ? 0xf4f4f0 : 0x16171c, undefined, true);
  }
  // Read by the grid, so it faces back down the road.
  site.sign(0, [x - t.tx[0] * 0.55, y + 7.45, z - t.tz[0] * 0.55], yaw + Math.PI, 7.6, 1.9, theme.gate, 0xffffff, 13);
  glow.at(x, y, z, yaw);
  for (const d of [-w - 1.2, w + 1.2]) glow.box(d, 9.4, 0, 1.3, 0.5, 1.3, theme.glow);
}

function boostPads(site: Site, theme: Theme): void {
  const t = site.track;
  for (const pad of t.pads) {
    const i = site.index(pad.s / t.length);
    const { glow } = site.sector(i);
    glow.raw();
    for (let k = 0; k < 4; k++) {
      const at = (d: number, along: number): V => {
        const j = (i + Math.round((along - pad.hl) / t.ds) + t.n) % t.n;
        const rest = along - pad.hl - Math.round((along - pad.hl) / t.ds) * t.ds;
        const [x, y, z] = site.beside(j, pad.d + d, 0.05);
        return [x + t.tx[j] * rest, y, z + t.tz[j] * rest];
      };
      const a = k * 2;
      const color = mix(theme.glow, 0xffffff, k * 0.16);
      for (const side of [-1, 1]) {
        const p = [at(0, a + 1.2), at(0, a + 2.4), at(side * pad.hw, a + 1.2), at(side * pad.hw, a)] as const;
        if (side > 0) glow.quad(p[3], p[2], p[1], p[0], color);
        else glow.quad(p[0], p[1], p[2], p[3], color);
      }
    }
  }
}

function buildSky(theme: Theme): Mesh {
  const { top, middle, low, disc, stars } = theme.sky;
  const from = theme.light.from;
  const len = Math.hypot(...from);
  const m = new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      top: { value: new Color(top) }, middle: { value: new Color(middle) }, low: { value: new Color(low) },
      disc: { value: new Color(disc?.color ?? 0) }, size: { value: disc?.size ?? 0 },
      sun: { value: [(disc?.at ?? from)[0] / len, (disc?.at ?? from)[1] / len, (disc?.at ?? from)[2] / len] },
      stars: { value: stars ? 1 : 0 },
    },
    vertexShader: `
      varying vec3 dir;
      void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 middle; uniform vec3 low; uniform vec3 disc; uniform float size; uniform vec3 sun; uniform float stars;
      varying vec3 dir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        vec3 d = normalize(dir);
        vec3 c = mix(low, middle, smoothstep(0.0, 0.22, d.y));
        c = mix(c, top, smoothstep(0.18, 0.75, d.y));
        if (size > 0.0) {
          float a = dot(d, normalize(sun));
          c = mix(c, disc, smoothstep(cos(size) , cos(size * 0.94), a));
          c += disc * 0.28 * pow(max(a, 0.0), 24.0);
        }
        if (stars > 0.0 && d.y > 0.05) {
          vec3 cell = floor(d * 90.0);
          vec3 f = fract(d * 90.0) - 0.5;
          c += step(0.988, hash(cell)) * smoothstep(0.32, 0.0, length(f)) * smoothstep(0.05, 0.4, d.y);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new Mesh(new SphereGeometry(500, 24, 16), m);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.matrixAutoUpdate = false;
  sky.name = 'sky';
  return sky;
}
