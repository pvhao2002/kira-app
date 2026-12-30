import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DynamicDrawUsage, Group, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, Points, ShaderMaterial, UniformsLib, UniformsUtils, type Texture,
} from 'three';
import { rng } from '../sim/math';

const random = rng(3);
const color = new Color();

/**
 * Smoke, dust and sparks. A particle is written once when it is born and then moved by the graphics card alone, so a
 * full screen of smoke costs the main thread nothing.
 */
class Particles {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly a: BufferAttribute;
  private readonly v: BufferAttribute;
  private readonly t: BufferAttribute;
  private readonly c: BufferAttribute;
  private readonly attributes: BufferAttribute[];
  private next = 0;
  private from = -1;
  private time = 0;

  constructor(private readonly max: number, spot: Texture, puff: Texture) {
    const g = new BufferGeometry();
    const make = (size: number): BufferAttribute => {
      const b = new BufferAttribute(new Float32Array(max * size), size);
      b.setUsage(DynamicDrawUsage);
      return b;
    };
    this.a = make(3);
    this.v = make(3);
    this.t = make(4).set(new Float32Array(max * 4).fill(-99));
    this.c = make(4);
    this.attributes = [this.a, this.v, this.t, this.c];
    g.setAttribute('position', this.a);
    g.setAttribute('velocity', this.v);
    /** Birth, life, size, growth. */
    g.setAttribute('timing', this.t);
    /** Colour, and how much it shines instead of covers. */
    g.setAttribute('tint', this.c);
    const m = new ShaderMaterial({
      uniforms: UniformsUtils.merge([UniformsLib.fog, { map: { value: null }, puff: { value: null }, time: { value: 0 }, scale: { value: 800 }, light: { value: 1 } }]),
      vertexShader: `
        attribute vec3 velocity; attribute vec4 timing; attribute vec4 tint;
        uniform float time; uniform float scale; varying vec4 vTint; varying float vAlpha; varying float vAge; varying vec2 vTurn;
        #include <fog_pars_vertex>
        void main() {
          float age = time - timing.x;
          float f = age / timing.y;
          vTint = tint;
          vAlpha = f < 0.0 || f > 1.0 ? 0.0 : (1.0 - f) * min(1.0, f * 9.0);
          vAge = f;
          float turn = fract(timing.x * 37.7) * 6.2832 + age * (fract(timing.x * 91.3) - 0.5) * 1.6;
          vTurn = vec2(cos(turn), sin(turn));
          float drag = (1.0 - exp(-2.6 * age)) / 2.6;
          vec3 p = position + velocity * drag + vec3(0.0, mix(0.5, -9.0 * age, tint.a) * age, 0.0);
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          float size = timing.z + timing.w * age;
          gl_Position = vAlpha > 0.0 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
          // Tested against the scene as if it stood half its size closer, so the road does not cut it in half.
          vec4 front = projectionMatrix * vec4(mvPosition.xy, min(-0.5, mvPosition.z + size * 0.5), 1.0);
          if (vAlpha > 0.0) gl_Position.z = front.z / front.w * gl_Position.w;
          gl_PointSize = min(size * scale / max(0.6, -mvPosition.z), 260.0);
          // Fades out right in front of the lens instead of popping.
          vAlpha *= smoothstep(0.8, 3.2, -mvPosition.z);
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D map, puff; uniform float light; varying vec4 vTint; varying float vAlpha; varying float vAge; varying vec2 vTurn;
        #include <fog_pars_fragment>
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          vec4 ball = texture2D(puff, vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x) + 0.5);
          // Smoke thins out from its edges, sparks stay as they are.
          float a = mix(smoothstep(vAge * 0.45, vAge * 0.45 + 0.65, ball.a) * 0.62, texture2D(map, gl_PointCoord).a, vTint.a) * vAlpha;
          vec3 c = mix(vTint.rgb * light * ball.r * 1.25, vTint.rgb, vTint.a);
          #ifdef USE_FOG
            c = mix(c, fogColor, smoothstep(fogNear, fogFar, vFogDepth) * (1.0 - vTint.a));
          #endif
          gl_FragColor = vec4(c, a * (1.0 - vTint.a));
          #include <colorspace_fragment>
          gl_FragColor.rgb *= a;
        }`,
      transparent: true, depthWrite: false, fog: true,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    });
    m.uniforms.map.value = spot;
    m.uniforms.puff.value = puff;
    this.points = new Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, hex: number, shine = 0): void {
    const i = this.next;
    this.next = (i + 1) % this.max;
    if (this.from < 0) this.from = i;
    this.a.setXYZ(i, x, y, z);
    this.v.setXYZ(i, vx, vy, vz);
    this.t.setXYZW(i, this.time, life, size, grow);
    color.setHex(hex);
    this.c.setXYZW(i, color.r, color.g, color.b, shine);
  }

  sparks(x: number, y: number, z: number, vx: number, vz: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.emit(x, y + 0.3, z, vx + (random() - 0.5) * 9, 2 + random() * 5, vz + (random() - 0.5) * 9, 0.35 + random() * 0.3, 0.16, 0, random() < 0.5 ? 0xffd070 : 0xff8a2a, 1);
    }
  }

  /** Uploads what was born since the last frame. */
  update(dt: number, viewHeight: number, fov: number): void {
    this.time += dt;
    const u = this.points.material.uniforms;
    u.time.value = this.time;
    u.scale.value = viewHeight / (2 * Math.tan((fov * Math.PI) / 360));
    if (this.from < 0) return;
    const wrapped = this.next <= this.from;
    for (const b of this.attributes) {
      if (wrapped) b.addUpdateRange(0, b.array.length);
      else b.addUpdateRange(this.from * b.itemSize, (this.next - this.from) * b.itemSize);
      b.needsUpdate = true;
    }
    this.from = -1;
  }
}

/** Black tyre marks, the newest `max` pieces for the whole field. They fade by themselves. */
class Skids {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly p: BufferAttribute;
  private readonly t: BufferAttribute;
  private readonly last: Float32Array;
  private next = 0;
  private time = 0;

  constructor(private readonly max: number, cars: number) {
    const g = new BufferGeometry();
    this.p = new BufferAttribute(new Float32Array(max * 12), 3).setUsage(DynamicDrawUsage) as BufferAttribute;
    this.t = new BufferAttribute(new Float32Array(max * 4).fill(-99), 1).setUsage(DynamicDrawUsage) as BufferAttribute;
    const index = new Uint16Array(max * 6);
    for (let i = 0; i < max; i++) index.set([0, 1, 3, 0, 3, 2].map((v) => i * 4 + v), i * 6);
    g.setAttribute('position', this.p);
    g.setAttribute('birth', this.t);
    g.setIndex(new BufferAttribute(index, 1));
    /** Per car and side: x, y, z of the last mark, and whether there is one. */
    this.last = new Float32Array(cars * 2 * 4);
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `
        attribute float birth; uniform float time; varying float a;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          a = 0.5 * clamp(1.0 - (time - birth) / 9.0, 0.0, 1.0) * (1.0 - smoothstep(60.0, 130.0, -p.z));
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: 'varying float a; void main() { gl_FragColor = vec4(0.03, 0.03, 0.04, a); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** Extends the mark of one tyre to (x, y, z); `off` lifts the pen. */
  draw(car: number, side: number, x: number, y: number, z: number, off: boolean): void {
    const at = (car * 2 + side) * 4;
    const { last } = this;
    if (off) {
      last[at + 3] = 0;
      return;
    }
    const [lx, ly, lz] = [last[at], last[at + 1], last[at + 2]];
    const dx = x - lx;
    const dz = z - lz;
    const len = Math.hypot(dx, dz);
    const fresh = last[at + 3] === 0 || len > 6;
    if (!fresh && len < 0.7) return;
    last[at] = x;
    last[at + 1] = y;
    last[at + 2] = z;
    last[at + 3] = 1;
    if (fresh) return;
    const i = this.next;
    this.next = (i + 1) % this.max;
    const w = 0.15;
    const nx = (-dz / len) * w;
    const nz = (dx / len) * w;
    // Left to right as seen along the way, so the face looks up.
    this.p.setXYZ(i * 4, lx - nx, ly + 0.03, lz - nz);
    this.p.setXYZ(i * 4 + 1, lx + nx, ly + 0.03, lz + nz);
    this.p.setXYZ(i * 4 + 2, x - nx, y + 0.03, z - nz);
    this.p.setXYZ(i * 4 + 3, x + nx, y + 0.03, z + nz);
    for (let k = 0; k < 4; k++) this.t.setX(i * 4 + k, this.time);
    this.p.addUpdateRange(i * 12, 12);
    this.t.addUpdateRange(i * 4, 4);
    this.p.needsUpdate = this.t.needsUpdate = true;
  }

  update(dt: number): void {
    this.time += dt;
    this.mesh.material.uniforms.time.value = this.time;
  }
}

/** Streaks rushing past the camera while a boost is on. Hangs on the camera. */
export class SpeedLines {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private strength = 0;

  constructor(count = 44) {
    const g = new BufferGeometry();
    const p = new Float32Array(count * 12);
    const s = new Float32Array(count * 4);
    const index: number[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + random();
      const r = 2.6 + random() * 2.6;
      const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
      const [tx, ty] = [-Math.sin(a) * 0.016, Math.cos(a) * 0.016];
      const len = 3 + random() * 5;
      p.set([x - tx, y - ty, 0, x + tx, y + ty, 0, x - tx, y - ty, -len, x + tx, y + ty, -len], i * 12);
      s.fill(random() * 40, i * 4, i * 4 + 4);
      index.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2);
    }
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('seed', new BufferAttribute(s, 1));
    g.setIndex(index);
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { time: { value: 0 }, strength: { value: 0 } },
      vertexShader: `
        attribute float seed; uniform float time; varying float a;
        void main() {
          vec3 p = position;
          float z = -40.0 + mod(seed + time * 75.0, 40.0);
          p.z += z;
          a = smoothstep(-40.0, -22.0, z) * (1.0 - smoothstep(-6.0, -1.5, z));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'uniform float strength; varying float a; void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, a * strength); }',
      transparent: true, depthWrite: false, depthTest: false, side: 2,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
  }

  update(dt: number, wanted: number): void {
    this.strength += (wanted - this.strength) * Math.min(1, dt * 6);
    const u = this.mesh.material.uniforms;
    u.time.value += dt;
    u.strength.value = this.strength * 0.5;
    this.mesh.visible = this.strength > 0.02;
  }
}

/** Marks of all cars, and the smoke, in one place. */
export class Effects {
  readonly group = new Group();
  readonly particles: Particles;
  readonly skids: Skids;

  constructor(cars: number, detail: number, { spot, puff }: { spot: Texture; puff: Texture }, readonly wet = false) {
    this.particles = new Particles([160, 340, 520][detail], spot, puff);
    this.skids = new Skids([240, 480, 700][detail], cars);
    this.group.add(this.particles.points, this.skids.mesh);
  }

  update(dt: number, viewHeight: number, fov: number): void {
    this.particles.update(dt, viewHeight, fov);
    this.skids.update(dt);
  }

  /** The textures are shared and stay. */
  dispose(): void {
    for (const { geometry, material } of [this.particles.points, this.skids.mesh]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
