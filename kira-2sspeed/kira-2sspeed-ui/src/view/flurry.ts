import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial } from 'three';
import { rng } from '../sim/math';

/** Metres each way around the eye in which petals fall. */
const BOX = [46, 16, 46] as const;

/** Petals in the wind. They are where the graphics card works them out to be, always around the camera, so they cost nothing else. */
export class Flurry {
  readonly mesh: Points<BufferGeometry, ShaderMaterial>;

  constructor(count: number, colors: readonly number[], night: boolean) {
    const random = rng(23);
    const g = new BufferGeometry();
    const seed = new Float32Array(count * 3).map(() => random());
    const tint = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) new Color(colors[i % colors.length]).multiplyScalar(night ? 0.55 : 1).toArray(tint, i * 3);
    g.setAttribute('position', new BufferAttribute(seed, 3));
    g.setAttribute('tint', new BufferAttribute(tint, 3));
    this.mesh = new Points(g, new ShaderMaterial({
      uniforms: { time: { value: 0 }, scale: { value: 800 } },
      vertexShader: `
        attribute vec3 tint; uniform float time, scale; varying vec3 c; varying vec2 turn; varying float a;
        const vec3 BOX = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
        void main() {
          float own = position.x * 6.2832 + position.z * 20.0;
          vec3 p = position * BOX + time * vec3(1.7, -1.05 - position.z * 0.5, 0.9);
          p += 0.5 * vec3(sin(time * 1.3 + own), 0.0, cos(time * 1.1 + own));
          p = mod(p - cameraPosition, BOX) - BOX * 0.5;
          vec4 m = viewMatrix * vec4(p + cameraPosition, 1.0);
          float d = -m.z;
          a = smoothstep(1.2, 3.0, d) * (1.0 - smoothstep(17.0, 23.0, length(p.xz)));
          gl_Position = a > 0.0 ? projectionMatrix * m : vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = min(0.18 * scale / max(1.0, d), 40.0);
          float r = time * (1.0 + position.y * 2.0) + own;
          turn = vec2(cos(r), sin(r));
          // They tumble, so one sees them now flat and now from the edge.
          c = vec3(tint * (0.82 + 0.18 * sin(r * 1.7)));
        }`,
      fragmentShader: `
        varying vec3 c; varying vec2 turn; varying float a;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          q = vec2(q.x * turn.x - q.y * turn.y, q.x * turn.y + q.y * turn.x);
          // A petal: round on one side, a notch on the other.
          if (length(q * vec2(1.0, 1.7)) > 0.46 || length(q - vec2(0.5, 0.0)) < 0.13) discard;
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  /** `scale`: pixels a metre has at a distance of one metre. */
  update(time: number, scale: number): void {
    const u = this.mesh.material.uniforms;
    u.time.value = time;
    u.scale.value = scale;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
