import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Euler, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type Material, type Texture,
} from 'three';
import { ITEMS, type ColorItem, type Look } from '../shop/catalog';
import type { Pose } from '../sim/car';
import { clamp, damp, rng, wrapAngle } from '../sim/math';
import { shapeOf, wheelGeometry, type CarShape } from './car-model';
import type { Effects } from './effects';

const random = rng(17);
const m = new Matrix4();
const base = new Matrix4();
const q = new Quaternion();
const pos = new Vector3();
const size = new Vector3();
const euler = new Euler(0, 0, 0, 'YXZ');
const tint = new Color();
const NONE = new Matrix4().makeScale(0, 0, 0);

interface Unit {
  shape: CarShape;
  look: Look;
  group: Group;
  pitch: number;
  roll: number;
  lean: number;
  squat: number;
  spin: number;
  steer: number;
  lastSpeed: number;
  puff: number;
}

const item = (list: readonly ColorItem[], i: number): ColorItem => list[i] ?? list[0];

/** Every car on the road. Bodies are meshes of their own, all the small parts are shared instances. */
export class Fleet {
  readonly group = new Group();
  private readonly units: Unit[];
  private readonly wheels: InstancedMesh;
  private readonly shadows: InstancedMesh;
  private readonly glows: InstancedMesh;
  private readonly flames: InstancedMesh;
  private readonly own: { dispose(): void }[] = [];
  private time = 0;

  constructor(looks: readonly Look[], detail: number, spot: Texture, night: boolean, private readonly effects: Effects | null) {
    const body: Material = detail > 0
      ? new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.08, envMapIntensity: night ? 0.55 : 0.85 })
      : new MeshLambertMaterial({ vertexColors: true });
    const lights = new MeshBasicMaterial({ vertexColors: true });
    this.own.push(body, lights);
    this.units = looks.map((look) => {
      const shape = shapeOf(look);
      const group = new Group();
      group.rotation.order = 'YXZ';
      group.add(new Mesh(shape.solid, body), new Mesh(shape.lights, lights));
      this.group.add(group);
      this.own.push(shape.solid, shape.lights);
      return { shape, look, group, pitch: 0, roll: 0, lean: 0, squat: 0, spin: 0, steer: 0, lastSpeed: 0, puff: 0 };
    });

    const n = looks.length;
    const instances = (g: BufferGeometry, mat: Material, count: number, order: number): InstancedMesh => {
      const mesh = new InstancedMesh(g, mat, count);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      this.own.push(g, mat, mesh);
      return mesh;
    };
    // A material of their own: sharing one between plain and instanced meshes makes three.js pick the shader anew every frame.
    this.wheels = instances(wheelGeometry(), body.clone(), n * 4, 0);
    const flat = (): BufferGeometry => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const decal = { map: spot, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 };
    this.shadows = instances(flat(), new MeshBasicMaterial({ ...decal, color: 0x05060c, opacity: night ? 0.75 : 0.62 }), n, 1);
    this.glows = instances(flat(), new MeshBasicMaterial({ ...decal, blending: AdditiveBlending }), n, 2);
    this.flames = instances(flameGeometry(), new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending }), n * 4, 5);
    for (let i = 0; i < n; i++) this.glows.setColorAt(i, tint.setHex(0));
    for (let i = 0; i < n * 4; i++) this.flames.setColorAt(i, tint.setHex(0));
  }

  shape(n: number): CarShape {
    return this.units[n].shape;
  }

  /** Call once per frame before placing the cars. */
  begin(dt: number): void {
    this.time += dt;
  }

  hide(n: number): void {
    this.units[n].group.visible = false;
    for (let k = 0; k < 4; k++) {
      this.wheels.setMatrixAt(n * 4 + k, NONE);
      this.flames.setMatrixAt(n * 4 + k, NONE);
    }
    this.shadows.setMatrixAt(n, NONE);
    this.glows.setMatrixAt(n, NONE);
  }

  place(n: number, p: Pose, dt: number): void {
    const u = this.units[n];
    const { shape } = u;
    const grounded = !p.airborne;
    // The road tilts the whole car, driving style only the body.
    const climb = Math.atan2(p.vy, Math.max(9, Math.abs(p.speed))) * Math.cos(wrapAngle(p.yaw - p.dir));
    u.pitch += (clamp(climb, -0.5, 0.5) - u.pitch) * damp(grounded ? 16 : 4, dt);
    const push = dt > 0 ? clamp((p.speed - u.lastSpeed) / dt / 60, -1, 1) : 0;
    u.lastSpeed = p.speed;
    u.squat += (push * 0.06 - u.squat) * damp(7, dt);
    const slip = wrapAngle(p.yaw - p.dir);
    u.lean += ((p.steer * 0.045 + slip * 0.07) * clamp(p.speed / 25, 0, 1) - u.lean) * damp(8, dt);
    u.steer += (clamp(p.drifting ? -slip * 0.7 + p.steer * 0.15 : p.steer * 0.42, -0.6, 0.6) - u.steer) * damp(14, dt);
    u.spin = (u.spin + (p.speed / shape.wheels.r) * dt) % (Math.PI * 2);

    const { group } = u;
    group.visible = true;
    group.position.set(p.x, p.y, p.z);
    group.rotation.set(-u.pitch - u.squat, p.yaw, u.lean);

    base.compose(pos.set(p.x, p.y, p.z), q.setFromEuler(euler.set(-u.pitch, p.yaw, 0)), size.set(1, 1, 1));
    const { wheels } = shape;
    for (let k = 0; k < 4; k++) {
      const front = k < 2;
      const r = front ? wheels.r : (wheels.rear2 ?? wheels.r);
      const side = k % 2 ? 1 : -1;
      euler.set(u.spin * (wheels.r / r), front ? u.steer : 0, 0);
      m.compose(pos.set(side * wheels.x, r, front ? wheels.front : wheels.rear), q.setFromEuler(euler), size.set(wheels.w, r, r));
      this.wheels.setMatrixAt(n * 4 + k, m.premultiply(base));
    }

    // Shadow and underglow stay on the road when the car leaves it.
    const air = clamp((p.y - p.road) / 5, 0, 1);
    euler.set(-u.pitch, p.yaw, 0);
    q.setFromEuler(euler);
    const w = shape.half.w * 2;
    const l = shape.half.l * 2;
    m.compose(pos.set(p.x, p.road + 0.035, p.z), q, size.set(w * (1.55 - air * 0.5), 1, l * (1.35 - air * 0.4)));
    this.shadows.setMatrixAt(n, m);
    const glow = item(ITEMS.glow, u.look[4]);
    if (glow.color === null) {
      this.glows.setMatrixAt(n, NONE);
    } else {
      m.compose(pos.set(p.x, p.road + 0.045, p.z), q, size.set(w * 2.3, 1, l * 1.75));
      this.glows.setMatrixAt(n, m);
      this.glows.setColorAt(n, this.shade(glow).multiplyScalar(0.85 * (1 - air * 0.6)));
    }

    const heat = p.nitroT > 0 ? 1 : p.boostT > 0 ? 0.55 : 0;
    const flame = item(ITEMS.flame, u.look[3]);
    for (let k = 0; k < 4; k++) {
      const at = shape.exhausts[k];
      if (!at || heat === 0) {
        this.flames.setMatrixAt(n * 4 + k, NONE);
        continue;
      }
      const flicker = 0.82 + random() * 0.36;
      m.compose(pos.set(-at[0], at[1], at[2]), q.identity(), size.set(0.24 + heat * 0.12, 0.24 + heat * 0.12, (0.7 + heat * 1.5) * flicker));
      this.flames.setMatrixAt(n * 4 + k, m.premultiply(group.matrix.compose(group.position, group.quaternion, group.scale)));
      this.flames.setColorAt(n * 4 + k, this.shade(flame));
    }
    this.marks(n, u, p, dt, heat);
  }

  /** Smoke colour of car `n` right now. */
  smoke(n: number): number {
    return this.shade(item(ITEMS.smoke, this.units[n].look[2])).getHex();
  }

  private shade(i: ColorItem): Color {
    tint.setHex(i.color ?? 0xffffff);
    if (i.cycle) tint.setHSL((this.time * 0.35) % 1, 0.9, 0.62);
    return tint;
  }

  /** Smoke, tyre marks and dust behind this car. */
  private marks(n: number, u: Unit, p: Pose, dt: number, heat: number): void {
    const { effects } = this;
    if (!effects) return;
    const slip = Math.abs(Math.sin(wrapAngle(p.yaw - p.dir)));
    const sliding = !p.airborne && p.speed > 9 && (p.drifting ? slip > 0.1 : slip > 0.3);
    const { wheels } = u.shape;
    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    for (let side = 0; side < 2; side++) {
      const s = side ? wheels.x : -wheels.x;
      effects.skids.draw(n, side, p.x - cos * s + sin * wheels.rear, p.road, p.z + sin * s + cos * wheels.rear, !sliding);
    }
    u.puff += sliding ? dt * (26 + slip * 44) : 0;
    while (u.puff > 1) {
      u.puff--;
      const s = random() < 0.5 ? wheels.x : -wheels.x;
      effects.particles.emit(
        p.x - cos * s + sin * wheels.rear, p.road + 0.25, p.z + sin * s + cos * wheels.rear,
        // The car drags its own smoke along, or it would be behind the camera before it shows.
        Math.sin(p.dir) * p.speed * 0.72 + (random() - 0.5) * 4, 0.7 + random() * 1.8, Math.cos(p.dir) * p.speed * 0.72 + (random() - 0.5) * 4,
        0.45 + random() * 0.4, 1.3 + random() * 0.8, 3.6, this.smoke(n),
      );
    }
    if (heat === 1 && random() < dt * 30) {
      const at = u.shape.exhausts[0];
      effects.particles.emit(p.x + sin * at[2], p.y + at[1], p.z + cos * at[2], Math.sin(p.dir) * p.speed * 0.5, 0.6, Math.cos(p.dir) * p.speed * 0.5,
        0.3, 0.5, 2, item(ITEMS.flame, u.look[3]).color ?? 0xffffff, 1);
    }
  }

  /** Call after all cars are placed. */
  commit(): void {
    for (const mesh of [this.wheels, this.shadows, this.glows, this.flames]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const thing of this.own) thing.dispose();
  }
}

/** Cone pointing backwards from the exhaust, white hot inside. */
function flameGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  const p: number[] = [];
  const c: number[] = [];
  const n = 7;
  for (const [r, l, f] of [[1, 1, 0.75], [0.55, 0.6, 1.6]]) {
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * 6.2832, ((i + 1) / n) * 6.2832];
      p.push(Math.cos(a) * r, Math.sin(a) * r, 0, 0, 0, -l, Math.cos(b) * r, Math.sin(b) * r, 0);
      c.push(f, f, f, 0, 0, 0, f, f, f);
    }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  return g;
}
