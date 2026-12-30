import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { rng } from '../sim/math';

/** Metres each way around the eye in which rain falls. */
const BOX = [30, 13, 30] as const;
/** Metres a second. */
const FALL = 13;

/**
 * Rain around the camera, worked out by the graphics card like the petals of `Flurry`. A drop is a thin streak along the way it
 * goes as seen from the moving eye, so at speed the rain comes at one.
 */
export class Rain {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly before = new Vector3(NaN, 0, 0);
  private readonly pace = new Vector3();
  private readonly now = new Vector3();

  constructor(count: number, night: boolean) {
    const random = rng(31);
    const g = new BufferGeometry();
    const seed = new Float32Array(count * 12);
    const end = new Float32Array(count * 8);
    const index: number[] = [];
    for (let i = 0; i < count; i++) {
      const at = [random(), random(), random()];
      for (let k = 0; k < 4; k++) {
        seed.set(at, (i * 4 + k) * 3);
        end.set([k & 1 ? 1 : -1, k & 2 ? 1 : 0], (i * 4 + k) * 2);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2);
    }
    g.setAttribute('position', new BufferAttribute(seed, 3));
    g.setAttribute('corner', new BufferAttribute(end, 2));
    g.setIndex(index);
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { time: { value: 0 }, pace: { value: this.pace }, light: { value: night ? 0.42 : 0.85 } },
      vertexShader: `
        attribute vec2 corner; uniform float time; uniform vec3 pace; varying float a; varying float side;
        const vec3 BOX = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
        void main() {
          vec3 way = vec3(1.1, -${FALL.toFixed(1)} * (0.85 + 0.3 * position.x), 0.6);
          vec3 p = mod(position * BOX + time * way - cameraPosition, BOX) - BOX * 0.5;
          // What one sees is where it goes against the eye, for as long as an eye takes a picture.
          vec4 head = viewMatrix * vec4(p + cameraPosition, 1.0);
          vec4 tail = viewMatrix * vec4(p + cameraPosition - (way - pace * 0.55) * 0.030, 1.0);
          vec2 along = normalize(tail.xy / max(0.3, -tail.z) - head.xy / max(0.3, -head.z) + 1e-5);
          vec4 m = mix(head, tail, corner.y);
          float d = -m.z;
          m.xy += vec2(-along.y, along.x) * corner.x * (0.0045 + 0.0012 * d);
          side = corner.x;
          a = smoothstep(0.7, 2.2, min(-head.z, -tail.z)) * (1.0 - smoothstep(9.0, 15.0, length(p.xz))) * mix(0.60, 0.16, corner.y);
          gl_Position = a > 0.0 ? projectionMatrix * m : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: `
        uniform float light; varying float a; varying float side;
        void main() { gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * light, a * (1.0 - side * side)); }`,
      transparent: true, depthWrite: false, side: 2,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  update(time: number, dt: number, eye: Vector3): void {
    const { before, pace, now } = this;
    this.mesh.material.uniforms.time.value = time;
    if (dt > 0) {
      now.subVectors(eye, before).divideScalar(dt);
      // The camera has jumped: that is no wind.
      if (now.lengthSq() < 120 ** 2) pace.lerp(now, Math.min(1, dt * 10));
      before.copy(eye);
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
