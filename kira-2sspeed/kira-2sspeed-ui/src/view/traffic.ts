import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, Vector3, type PerspectiveCamera, type Scene, type ShaderMaterial } from 'three';
import type { Pack, Raw } from '../art/unpack';
import { STREAM, type Body, type Traffic } from '../sim/traffic';
import type { Air } from './air';
import { solids } from './materials';
import { blot } from './shadow';

/** Metres one sees them, and those whose shadow is in the picture of shadows. */
const [SEEN, SHADED] = [300, 60];
/** Metres round a vehicle within which a camera would look at it from inside. */
const INSIDE = 1;
/** Those this near are drawn even when they are behind: their shadow or a corner may be in the picture. */
const NEAR = 12;

const m = new Matrix4();
const q = new Quaternion();
const turn = new Euler(0, 0, 0, 'YXZ');
const at = new Vector3();
const size = new Vector3();
const look = new Vector3();
const tint = new Color();

function geometryOf(raw: Raw): BufferGeometry {
  const { nv, data } = raw;
  const paint = new Uint8Array(nv * 4);
  const light = new Uint8Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const [r, g, b, flag, open] = data!.subarray(i * 5, i * 5 + 5);
    // The last one says whether it is painted in the colour of the vehicle.
    paint.set([r, g, b, flag === 255 ? 255 : 0], i * 4);
    light.set([255, open, flag === 128 ? 255 : 0, 0], i * 4);
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(raw.position, 3));
  out.setAttribute('normal', new BufferAttribute(raw.normal!, 4, true));
  out.setAttribute('paint', new BufferAttribute(paint, 4, true));
  out.setAttribute('light', new BufferAttribute(light, 4, true));
  out.setIndex(new BufferAttribute(raw.index, 1));
  return out;
}

/** Everybody else on the road: one draw call for each kind of vehicle, and one for all shadows. */
export class TrafficView {
  readonly meshes: InstancedMesh[];
  private readonly shadows: InstancedMesh;
  private readonly body: Body = { x: 0, y: 0, z: 0, yaw: 0, slope: 0, s: 0, d: 0, speed: 0 };

  /** `above`: where shadows are drawn. */
  constructor(private readonly traffic: Traffic, art: Pack<object>, air: Air, night: boolean, private readonly above: Scene) {
    const material = solids(air, night);
    this.meshes = STREAM.map(({ name }, k) => {
      const mesh = new InstancedMesh(geometryOf(art.meshes.get(name)!), material, Math.max(1, traffic.kind.reduce((n, kind) => n + Number(kind === k), 0)));
      mesh.setColorAt(0, tint.setHex(0));
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.instanceColor!.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      return mesh;
    });
    this.shadows = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blot('vec2 e = smoothstep(vec2(1.0), vec2(0.55, 0.72), abs(vUv)); float k = e.x * e.y; gl_FragColor = vec4(k * 0.55, k * 0.75, 0.0, 1.0);'), 64);
    this.shadows.instanceMatrix.setUsage(DynamicDrawUsage);
    this.shadows.frustumCulled = false;
    above.add(this.shadows);
  }

  /** `ms`: time of the race. */
  update(ms: number, camera: PerspectiveCamera): void {
    const { traffic, meshes, shadows, body: b } = this;
    const { position: eye } = camera;
    camera.getWorldDirection(look);
    for (const mesh of meshes) mesh.count = 0;
    let dark = 0;
    for (let j = 0; j < traffic.count; j++) {
      traffic.at(j, ms, b);
      const [dx, dy, dz] = [b.x - eye.x, b.y - eye.y, b.z - eye.z];
      const far = Math.hypot(dx, dy, dz);
      if (far > SEEN) continue;
      q.setFromEuler(turn.set(-b.slope, b.yaw, 0));
      const kind = traffic.kind[j];
      const { wide, long } = STREAM[kind];
      if (far < SHADED && dark < 64) {
        shadows.setMatrixAt(dark++, m.compose(at.set(b.x, 0, b.z), q.setFromEuler(turn.set(0, b.yaw, 0)), size.set(wide * 2 + 0.7, 1, long * 2 + 0.7)));
        q.setFromEuler(turn.set(-b.slope, b.yaw, 0));
      }
      const [sin, cos] = [Math.sin(b.yaw), Math.cos(b.yaw)];
      if (Math.abs(dx * cos - dz * sin) < wide + INSIDE && Math.abs(dx * sin + dz * cos) < long + INSIDE && dy > -4) continue;
      if (far > NEAR && dx * look.x + dy * look.y + dz * look.z < far * 0.25) continue;
      const mesh = meshes[kind];
      mesh.setMatrixAt(mesh.count, m.compose(at.set(b.x, b.y, b.z), q, size.set(1, 1, 1)));
      mesh.setColorAt(mesh.count++, tint.setHex(traffic.paint[j]).convertLinearToSRGB());
    }
    shadows.count = dark;
    shadows.instanceMatrix.needsUpdate = true;
    for (const mesh of meshes) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    }
  }

  dispose(): void {
    this.above.remove(this.shadows);
    (this.meshes[0].material as ShaderMaterial).dispose();
    (this.shadows.material as ShaderMaterial).dispose();
    for (const mesh of [...this.meshes, this.shadows]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}
