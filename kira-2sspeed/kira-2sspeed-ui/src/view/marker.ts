import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { LONG, WIDE, type Stop } from '../sim/trip';

/** Metres of light above the road. */
const HIGH = 7;

/** Where to stop: a lit frame on the road with light rising from its edge, seen from far down the street. */
export class Marker {
  readonly group = new Group();
  private readonly time = { value: 0 };
  private readonly color = { value: new Color() };
  private readonly wall: Mesh<CylinderGeometry, ShaderMaterial>;
  private readonly floor: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor() {
    const uniforms = { uTime: this.time, uColor: this.color };
    const light = { uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide };
    this.wall = new Mesh(new CylinderGeometry(1, 1, HIGH, 40, 1, true).translate(0, HIGH / 2, 0), new ShaderMaterial({
      ...light,
      vertexShader: 'varying float h; varying float far; void main() { h = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); far = length(p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying float h; varying float far;
        void main() { // From close by the road has to be seen.
          float up = pow(1.0 - h, 2.2) * smoothstep(7.0, 26.0, far); gl_FragColor = vec4(uColor * up * (0.30 + 0.16 * sin(h * 26.0 - uTime * 5.0)), 1.0); }`,
    }));
    this.floor = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({
      ...light, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: 'varying vec2 q; void main() { q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 q;
        void main() {
          float r = length(q);
          if (r > 1.0) discard;
          float edge = smoothstep(0.86, 0.93, r) * (1.0 - smoothstep(0.97, 1.0, r));
          float wave = smoothstep(0.10, 0.0, abs(r - fract(uTime * 0.55))) * (1.0 - r) * 0.7;
          gl_FragColor = vec4(uColor * (edge * 0.8 + wave * 0.6 + 0.05), 1.0);
        }`,
    }));
    this.wall.scale.set(WIDE - 0.5, 1, LONG);
    this.floor.scale.copy(this.wall.scale);
    this.floor.position.y = 0.05;
    this.wall.renderOrder = this.floor.renderOrder = 4;
    this.group.add(this.floor, this.wall);
    this.group.visible = false;
  }

  /** `color`: what waits there. */
  show(stop: Stop | null, color = 0): void {
    this.group.visible = stop !== null;
    if (!stop) return;
    this.group.position.set(stop.x, stop.y, stop.z);
    this.group.rotation.y = stop.yaw;
    this.color.value.setHex(color);
  }

  update(dt: number): void {
    this.time.value += dt;
  }

  dispose(): void {
    for (const { geometry, material } of [this.wall, this.floor]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
