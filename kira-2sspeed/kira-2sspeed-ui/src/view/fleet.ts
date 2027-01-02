import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type Material, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import type { VehicleArt, Who } from '../art/load';
import type { Look } from '../shop/catalog';
import type { Pose } from '../sim/car';
import { clamp, damp, rng, wrapAngle } from '../sim/math';
import type { Air } from './air';
import type { Effects } from './effects';
import { blot, ShadowPicture } from './shadow';
import { canvasTexture, FONT } from './textures';
import { carOf, FRAMES, geometryOf, personOf, riderOf, shadowMaterial, vehicleMaterial, VehicleUniforms, wornBy, type Frame, type VehicleGeometry } from './vehicle';

const random = rng(17);
const m = new Matrix4();
const t = new Matrix4();
const q = new Quaternion();
const pos = new Vector3();
const size = new Vector3();
const euler = new Euler(0, 0, 0, 'YXZ');
const axis = new Vector3();
const tint = new Color();
const NONE = new Matrix4().makeScale(0, 0, 0);

/** Closer than this a vehicle shows all its details, when the machine is up to it. */
const CLOSE = 11;
/** Further away than this its outline is enough. */
const DISTANT = 42;
/** Metres covered by the picture of shadows on the road, and how far in front of the player its middle lies. */
const MASK = 56;
const MASK_AHEAD = 17;

export interface Garage {
  hi: Map<string, VehicleArt>;
  lo: Map<string, VehicleArt>;
}

/** Where a vehicle is on the street, for what it mirrors. */
export interface Spot {
  s: number;
  d: number;
  tx: number;
  tz: number;
  wall: number;
}

/** Somebody who is taken along. */
interface Guest {
  u: VehicleUniforms;
  /** Everybody there is a file of, and their shadows. */
  seats: ReadonlyMap<Who, Mesh>;
  shades: ReadonlyMap<Who, Mesh>;
  /** From the driver's place to theirs. */
  shift: Matrix4;
  who: Who | null;
  /** Which way they look, 0 straight ahead. */
  look: number;
}

interface Unit {
  guest: Guest | null;
  frame: Frame;
  look: Look;
  u: VehicleUniforms;
  group: Group;
  far: Mesh;
  lo: Mesh[];
  hi: Mesh[];
  shadow: Mesh;
  floor: { value: number };
  pitch: number;
  roll: number;
  squat: number;
  spin: number;
  steer: number;
  turn: number;
  lastSpeed: number;
  lastDir: number;
  puff: number;
  /** The same for water off the wheels. */
  spray: number;
}

/** Turns `out` about an axis through a point. */
function around(out: Matrix4, x: number, y: number, z: number, ax: Vector3, angle: number): Matrix4 {
  out.makeRotationAxis(ax, angle);
  const e = out.elements;
  e[12] = x - (e[0] * x + e[4] * y + e[8] * z);
  e[13] = y - (e[1] * x + e[5] * y + e[9] * z);
  e[14] = z - (e[2] * x + e[6] * y + e[10] * z);
  return out;
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

export interface Rider {
  look: Look;
  name: string;
  /** Repeats an earlier run: see-through. */
  ghost?: boolean;
}

/** Everybody on the road, with their shadows, lights and flames. */
export class Fleet {
  readonly group = new Group();
  private readonly units: Unit[];
  private readonly glows: InstancedMesh;
  private readonly flames: InstancedMesh;
  private readonly contacts: InstancedMesh;
  private readonly beams: InstancedMesh | null = null;
  private readonly own: { dispose(): void }[] = [];
  private readonly picture: ShadowPicture;
  private time = 0;
  private crate: Mesh | null = null;
  /** Where shadows are drawn: seen from above. */
  readonly above: Scene;

  constructor(riders: readonly Rider[], private readonly garage: Garage, private readonly detail: number, private readonly air: Air, private readonly night: boolean, spot: Texture, private readonly effects: Effects | null, street = true) {
    this.picture = new ShadowPicture(air, [512, 768, 1024][detail], MASK);
    this.own.push(this.picture);
    const { scene: above } = this.picture;
    this.above = above;
    const shapes = new Map<string, VehicleGeometry>();
    const shapeOf = (look: Look, level: 'hi' | 'lo'): VehicleGeometry | null => {
      const { model } = carOf(look);
      const art = garage[level].get(model);
      // In full detail come only those who are seen from close by.
      if (!art?.riders.has(riderOf(look))) return null;
      const key = `${model}.${level}.${riderOf(look)}`;
      let g = shapes.get(key);
      if (!g) {
        g = geometryOf(art, riderOf(look));
        shapes.set(key, g);
        this.own.push(g.solid, g.shade);
        if (g.glass) this.own.push(g.glass);
      }
      return g;
    };
    this.units = riders.map(({ look, ghost }) => {
      const u = new VehicleUniforms();
      u.wear(look);
      const solid = vehicleMaterial(air, u, { night, fine: detail > 0, street, ghost });
      const glass = vehicleMaterial(air, u, { night, glass: true, fine: true, street, ghost });
      const floor = { value: 0 };
      const dark = shadowMaterial(u, air.uSun, floor);
      this.own.push(solid, glass, dark);
      const group = new Group();
      group.rotation.order = 'YXZ';
      const meshes = (g: VehicleGeometry | null): Mesh[] => {
        if (!g) return [];
        const list = [new Mesh(g.solid, solid)];
        if (g.glass) {
          const pane = new Mesh(g.glass, glass);
          pane.renderOrder = 3;
          list.push(pane);
        }
        group.add(...list);
        return list;
      };
      const lo = meshes(shapeOf(look, 'lo'));
      const hi = meshes(shapeOf(look, 'hi'));
      const { shade } = (shapeOf(look, 'lo') ?? shapeOf(look, 'hi'))!;
      const far = new Mesh(shade, solid);
      group.add(far);
      const shadow = new Mesh(shade, dark);
      shadow.frustumCulled = false;
      shadow.matrixAutoUpdate = false;
      above.add(shadow);
      this.group.add(group);
      return { guest: null, frame: FRAMES[carOf(look).model], look, u, group, far, lo, hi, shadow, floor, pitch: 0, roll: 0, squat: 0, spin: 0, steer: 0, turn: 0, lastSpeed: 0, lastDir: 0, puff: 0, spray: 0 };
    });

    const n = riders.length;
    const instances = (g: BufferGeometry, mat: Material, count: number, order: number, into: Group | Scene): InstancedMesh => {
      const mesh = new InstancedMesh(g, mat, count);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      into.add(mesh);
      this.own.push(g, mat, mesh);
      return mesh;
    };
    const flat = (): BufferGeometry => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.glows = instances(flat(), new MeshBasicMaterial({ map: spot, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: AdditiveBlending }), n, 2, this.group);
    this.flames = instances(flameGeometry(), flameMaterial(), n * 2, 5, this.group);
    for (let i = 0; i < n; i++) this.glows.setColorAt(i, tint.setHex(0));
    for (let i = 0; i < n * 2; i++) this.flames.setColorAt(i, tint.setHex(0));
    this.contacts = instances(flat(), blot('gl_FragColor = vec4(0.0, pow(max(0.0, 1.0 - length(vUv)), 0.75), 0.0, 1.0);'), n, 1, above);
    if (night) {
      // vUv.y runs from the lamps (-1) to the end of the beam (1).
      this.beams = instances(flat(), blot('float z = vUv.y * 0.5 + 0.5; float w = 0.16 + 0.60 * z; float b = exp(-2.2 * vUv.x * vUv.x / (w * w)) * smoothstep(0.0, 0.10, z) * exp(-2.6 * z) * smoothstep(1.0, 0.8, z); gl_FragColor = vec4(0.0, 0.0, b, 1.0);'), n, 1, above);
    }
  }

  begin(dt: number): void {
    this.time += dt;
  }

  /** Somebody gets on behind the driver, or beside them in a car; null gets off again. */
  board(n: number, rider: Rider | null): void {
    const unit = this.units[n];
    if (!unit.guest && rider) unit.guest = this.seat(unit);
    const { guest } = unit;
    if (!guest) return;
    guest.who = rider && riderOf(rider.look);
    guest.look = 0;
    if (rider) guest.u.wear(rider.look);
    for (const list of [guest.seats, guest.shades]) for (const [who, mesh] of list) mesh.visible = who === guest.who;
  }

  /** A box for what is to be delivered, behind whoever rides; there is no seeing it in a car. */
  load(n: number, on: boolean): void {
    const unit = this.units[n];
    if (on && !this.crate && unit.frame.two) {
      const face = canvasTexture(128, 128, (g) => {
        g.fillStyle = '#e8502a';
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#ffe9c9';
        g.fillRect(0, 50, 128, 40);
        g.fillStyle = '#b5341a';
        g.fillRect(0, 0, 128, 12);
        g.font = `800 27px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('MANG VỀ', 64, 71);
      });
      const [shape, skin] = [new BoxGeometry(0.44, 0.4, 0.4), new MeshBasicMaterial({ map: face, color: this.night ? 0x9a93a8 : 0xffffff })];
      // Nothing is written on the lid and below.
      const uv = shape.getAttribute('uv');
      for (let k = 8; k < 16; k++) uv.setXY(k, 0.5, 0.75);
      this.own.push(face, shape, skin);
      this.crate = new Mesh(shape, skin);
      this.crate.position.set(0, unit.frame.hip[1] + 0.2, unit.frame.hip[2] - 0.44);
      unit.group.add(this.crate);
    }
    if (this.crate) this.crate.visible = on;
  }

  /** Whoever is taken along turns their head. */
  glance(n: number, angle: number): void {
    const { guest } = this.units[n];
    if (guest) guest.look = clamp(angle, -1.1, 1.1);
  }

  private seat(unit: Unit): Guest {
    const { model } = carOf(unit.look);
    const art = (this.garage.hi.get(model) ?? this.garage.lo.get(model))!;
    const u = new VehicleUniforms(undefined, unit.u);
    const solid = vehicleMaterial(this.air, u, { night: this.night, fine: this.detail > 0, street: true });
    const dark = shadowMaterial(u, this.air.uSun, unit.floor);
    this.own.push(solid, dark);
    const [seats, shades] = [new Map<Who, Mesh>(), new Map<Who, Mesh>()];
    for (const who of art.riders.keys()) {
      const shape = personOf(art, who);
      this.own.push(shape);
      const [seat, shade] = [new Mesh(shape, solid), new Mesh(shape, dark)];
      unit.group.add(seat);
      shade.frustumCulled = shade.matrixAutoUpdate = false;
      this.above.add(shade);
      seats.set(who, seat);
      shades.set(who, shade);
    }
    return {
      u, who: null, look: 0, seats, shades,
      shift: unit.frame.two ? new Matrix4().makeTranslation(0, 0.06, -0.37) : new Matrix4().makeTranslation(-2 * unit.frame.hip[0], 0, 0),
    };
  }

  /** The passenger leans with the driver, and looks around as they like. */
  private ride(guest: Guest, unit: Unit, own: Matrix4): void {
    const { u, shift, look } = guest;
    const { neck } = unit.frame;
    u.parts[5].multiplyMatrices(own, shift);
    u.parts[6].copy(u.parts[5]).multiply(around(t, neck[0], neck[1], neck[2], Y, look));
    const shade = guest.shades.get(guest.who!)!;
    shade.matrix.copy(unit.group.matrix);
    shade.matrixWorldNeedsUpdate = true;
  }

  hide(n: number): void {
    const unit = this.units[n];
    if (unit.guest?.who) unit.guest.shades.get(unit.guest.who)!.visible = false;
    unit.group.visible = unit.shadow.visible = false;
    for (let k = 0; k < 2; k++) this.flames.setMatrixAt(n * 2 + k, NONE);
    this.glows.setMatrixAt(n, NONE);
    this.contacts.setMatrixAt(n, NONE);
    this.beams?.setMatrixAt(n, NONE);
  }

  /** `eye`: distance to the camera. */
  place(n: number, p: Pose, dt: number, spot: Spot, eye: number): void {
    const unit = this.units[n];
    const { frame: f, u, group } = unit;
    const { two } = f;
    // The road tilts the whole vehicle, driving style only what sits on the wheels.
    const climb = Math.atan2(p.vy, Math.max(9, Math.abs(p.speed))) * Math.cos(wrapAngle(p.yaw - p.dir));
    unit.pitch += (clamp(climb, -0.5, 0.5) - unit.pitch) * damp(p.airborne ? 4 : 16, dt);
    const push = dt > 0 ? clamp((p.speed - unit.lastSpeed) / dt / 60, -1, 1) : 0;
    unit.lastSpeed = p.speed;
    unit.squat += (push * (two ? 0.05 : 0.026) - unit.squat) * damp(7, dt);
    const slip = wrapAngle(p.yaw - p.dir);
    const rate = dt > 0 ? wrapAngle(p.dir - unit.lastDir) / dt : 0;
    unit.lastDir = p.dir;
    unit.turn += (clamp(rate, -3, 3) - unit.turn) * damp(10, dt);
    // Two wheels lean into a bend, four lean out of it.
    const pull = (unit.turn * p.speed) / 9.8;
    const roll = two ? -clamp(Math.atan(pull * 0.52) + slip * 0.25, -0.66, 0.66) : clamp(pull * 0.022 + slip * 0.03, -0.075, 0.075);
    unit.roll += (roll - unit.roll) * damp(two ? 7 : 8, dt);
    const lock = two ? 0.3 : 0.42;
    unit.steer += (clamp(p.drifting ? -slip * 0.75 + p.steer * 0.12 : p.steer * lock * (two ? clamp(1.3 - p.speed / 45, 0.3, 1) : 1), -0.6, 0.6) - unit.steer) * damp(14, dt);
    unit.spin = (unit.spin + (p.speed / f.rf) * dt) % (Math.PI * 2);

    group.visible = unit.shadow.visible = true;
    const close = unit.hi.length > 0 && (unit.lo.length === 0 || eye < CLOSE);
    const distant = !close && eye > DISTANT;
    unit.far.visible = distant;
    for (const it of unit.hi) it.visible = close;
    for (const it of unit.lo) it.visible = !close && !distant;
    group.position.set(p.x, p.y, p.z);
    group.rotation.set(-unit.pitch, p.yaw, two ? unit.roll : 0);
    group.updateMatrix();

    const { parts } = u;
    // The body on its springs. The wheels stay on the road.
    if (two) {
      around(parts[0], 0, f.rr, f.rear, X, -unit.squat);
    } else {
      around(parts[0], 0, 0.4, 0, X, -unit.squat).premultiply(around(t, 0, 0.35, 0, Z, unit.roll));
    }
    const ratio = f.rf / f.rr;
    around(parts[2], 0, f.rr, f.rear, X, unit.spin * ratio);
    if (two) {
      axis.set(0, Math.cos(f.steer[2]), -Math.sin(f.steer[2]));
      around(parts[3], 0, f.steer[0], f.steer[1], axis, unit.steer).premultiply(parts[0]);
      around(parts[1], 0, f.rf, f.front, X, unit.spin);
      around(t, 0, f.steer[0], f.steer[1], axis, unit.steer);
      parts[1].premultiply(t);
      // The rider moves with the machine, a little less than it.
      around(parts[5], f.hip[0], f.hip[1], f.hip[2], Z, -unit.roll * 0.10).premultiply(parts[0]);
    } else {
      axis.set(0, Math.sin(f.steer[2]), -Math.cos(f.steer[2]));
      around(parts[3], 0.37, f.steer[0], f.steer[1], axis, unit.steer * 1.1).premultiply(parts[0]);
      for (const side of [1, -1]) {
        const part = parts[side > 0 ? 1 : 4];
        around(part, side * f.track, f.rf, f.front, X, unit.spin);
        part.premultiply(around(t, side * f.track, f.rf, f.front, Y, unit.steer));
      }
      around(parts[5], f.hip[0], f.hip[1], f.hip[2], Z, unit.roll * 0.8).premultiply(parts[0]);
    }
    around(parts[6], f.neck[0], f.neck[1], f.neck[2], Y, clamp(unit.steer * 0.8 + unit.turn * 0.16, -0.6, 0.6));
    parts[6].premultiply(around(t, f.neck[0], f.neck[1], f.neck[2], Z, two ? -unit.roll * 0.45 : 0)).premultiply(parts[5]);
    u.braking = push < -0.14 && p.speed > 1;
    if (unit.guest?.who) {
      unit.guest.shades.get(unit.guest.who)!.visible = true;
      this.ride(unit.guest, unit, parts[5]);
    }

    const air = clamp((p.y - p.road) / 5, 0, 1);
    u.at.set(spot.s, spot.d, p.y - p.road);
    u.way.set(spot.tx, spot.tz);
    u.wall.value = spot.wall;
    unit.floor.value = p.road;
    unit.shadow.matrix.copy(group.matrix);
    unit.shadow.matrixWorldNeedsUpdate = true;

    // Below the vehicle: the dark of its contact with the road, the light of its tubes and lamps.
    q.setFromEuler(euler.set(0, p.yaw, 0));
    const w = f.half.w * 2;
    const l = f.half.l * 2;
    const fade = 1 - air * 0.8;
    m.compose(pos.set(p.x, 0, p.z), q, size.set(w * (two ? 2.0 : 1.5) * fade, 1, l * 1.32 * fade));
    this.contacts.setMatrixAt(n, m);
    if (this.beams) {
      const long = 26;
      const sin = Math.sin(p.yaw);
      const cos = Math.cos(p.yaw);
      const ahead = f.lamp + long / 2 - 0.4;
      // The plane's -z side is where vUv.y is 1.
      q.setFromEuler(euler.set(0, p.yaw + Math.PI, 0));
      m.compose(pos.set(p.x + sin * ahead, 0, p.z + cos * ahead), q, size.set(two ? 9 : 14, 1, long));
      this.beams.setMatrixAt(n, m);
    }
    const glow = wornBy(unit.look, 'glow');
    if (glow.color === null) {
      this.glows.setMatrixAt(n, NONE);
    } else {
      q.setFromEuler(euler.set(-unit.pitch, p.yaw, 0));
      m.compose(pos.set(p.x, p.road + 0.045, p.z), q, size.set(w * (two ? 4.2 : 2.3), 1, l * 1.75));
      this.glows.setMatrixAt(n, m);
      this.glows.setColorAt(n, this.shade(glow.color, glow.cycle).multiplyScalar((this.night ? 0.95 : 0.7) * (1 - air * 0.6)));
    }

    const heat = p.nitroT > 0 ? 1 : p.boostT > 0 ? 0.55 : 0;
    const flame = wornBy(unit.look, 'flame');
    for (let k = 0; k < 2; k++) {
      const at = f.exhausts[k];
      if (!at || heat === 0) {
        this.flames.setMatrixAt(n * 2 + k, NONE);
        continue;
      }
      const flicker = 0.82 + random() * 0.36;
      const wide = (two ? 0.075 : 0.095) + heat * 0.045;
      m.compose(pos.set(at[0], at[1], at[2]), q.identity(), size.set(wide, wide, (0.45 + heat * 1.15) * flicker));
      this.flames.setMatrixAt(n * 2 + k, m.premultiply(group.matrix));
      this.flames.setColorAt(n * 2 + k, this.shade(flame.color ?? 0xffffff, flame.cycle));
    }
    this.marks(n, unit, p, dt, heat);
  }

  /** Smoke colour of vehicle `n` right now. */
  smoke(n: number): number {
    const s = wornBy(this.units[n].look, 'smoke');
    return this.shade(s.color ?? 0xffffff, s.cycle).getHex();
  }

  private shade(hex: number, cycle?: boolean): Color {
    tint.setHex(hex);
    if (cycle) tint.setHSL((this.time * 0.35) % 1, 0.9, 0.62);
    return tint;
  }

  /** Smoke, tyre marks and dust behind this vehicle. */
  private marks(n: number, unit: Unit, p: Pose, dt: number, heat: number): void {
    const { effects } = this;
    if (!effects) return;
    const f = unit.frame;
    const slip = Math.abs(Math.sin(wrapAngle(p.yaw - p.dir)));
    const sliding = !p.airborne && p.speed > 9 && (p.drifting ? slip > 0.1 : slip > 0.3);
    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    for (let side = 0; side < (f.two ? 1 : 2); side++) {
      const s = f.two ? 0 : side ? f.track : -f.track;
      effects.skids.draw(n, side, p.x - cos * s + sin * f.rear, p.road, p.z + sin * s + cos * f.rear, !sliding || effects.wet);
    }
    unit.puff += sliding ? dt * (30 + slip * 50) * (f.two ? 0.7 : 1) : 0;
    while (unit.puff > 1) {
      unit.puff--;
      const s = f.two ? (random() - 0.5) * 0.2 : random() < 0.5 ? f.track : -f.track;
      effects.particles.emit(
        p.x - cos * s + sin * f.rear, p.road + 0.2, p.z + sin * s + cos * f.rear,
        // The vehicle drags its own smoke along, or it would be behind the camera before it shows.
        Math.sin(p.dir) * p.speed * 0.72 + (random() - 0.5) * 4, 0.7 + random() * 1.8, Math.cos(p.dir) * p.speed * 0.72 + (random() - 0.5) * 4,
        0.55 + random() * 0.45, (f.two ? 0.7 : 1.0) + random() * 0.7, 3.0, this.smoke(n),
      );
    }
    // Water off the wheels: a low veil behind everything that moves.
    if (effects.wet && !p.airborne && p.speed > 7) {
      unit.spray += dt * Math.min(26, p.speed * 0.6);
      while (unit.spray > 1) {
        unit.spray--;
        const s = f.two ? 0 : random() < 0.5 ? f.track : -f.track;
        effects.particles.emit(
          p.x - cos * s + sin * f.rear, p.road + 0.12, p.z + sin * s + cos * f.rear,
          Math.sin(p.dir) * p.speed * 0.6 + (random() - 0.5) * 2.4, 1 + random() * (0.6 + p.speed * 0.035), Math.cos(p.dir) * p.speed * 0.6 + (random() - 0.5) * 2.4,
          0.3 + random() * 0.25, f.two ? 0.35 : 0.5, 2.6, 0xaebbc6,
        );
      }
    }
    if (heat === 1 && random() < dt * 30) {
      const at = f.exhausts[0];
      effects.particles.emit(p.x + cos * at[0] + sin * at[2], p.y + at[1], p.z - sin * at[0] + cos * at[2], Math.sin(p.dir) * p.speed * 0.5, 0.6, Math.cos(p.dir) * p.speed * 0.5,
        0.3, 0.4, 2, wornBy(unit.look, 'flame').color ?? 0xffffff, 1);
    }
  }

  /** Call after everybody is placed. */
  commit(): void {
    for (const mesh of [this.glows, this.flames, this.contacts, this.beams]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Draws the shadows around the player. Call before the scene itself. */
  shadows(renderer: WebGLRenderer, p: Pose, ahead = MASK_AHEAD): void {
    this.picture.draw(renderer, p.x + Math.sin(p.yaw) * ahead, p.z + Math.cos(p.yaw) * ahead);
  }

  dispose(): void {
    for (const thing of this.own) thing.dispose();
  }
}

/** A teardrop pointing backwards from the exhaust: radius at each step of its length. */
function flameGeometry(): BufferGeometry {
  const shape = [[0, 0.7], [0.1, 0.98], [0.26, 0.95], [0.5, 0.66], [0.76, 0.3], [1, 0.02]];
  const around_ = 10;
  const p: number[] = [];
  const n: number[] = [];
  const index: number[] = [];
  shape.forEach(([along, r], i) => {
    const [a0, r0] = shape[Math.max(0, i - 1)];
    const [a1, r1] = shape[Math.min(shape.length - 1, i + 1)];
    for (let k = 0; k <= around_; k++) {
      const a = (k / around_) * Math.PI * 2;
      p.push(Math.cos(a) * r, Math.sin(a) * r, -along);
      n.push(Math.cos(a), Math.sin(a), (r1 - r0) / (a1 - a0));
      if (i === 0 || k === around_) continue;
      const q = i * (around_ + 1) + k;
      index.push(q, q + 1, q - around_ - 1, q + 1, q - around_, q - around_ - 1);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setIndex(index);
  return g;
}

/** Burning gas: thick in the middle, nothing at the edges, white near the exhaust. */
const flameMaterial = (): ShaderMaterial => new ShaderMaterial({
  vertexShader: `varying vec3 vN, vP, vC; varying float vAlong;
    void main() {
      mat3 m = mat3(modelMatrix * instanceMatrix);
      vN = m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])));
      vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vP = w.xyz; vC = instanceColor; vAlong = -position.z;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `varying vec3 vN, vP, vC; varying float vAlong;
    void main() {
      float thick = abs(dot(normalize(vN), normalize(cameraPosition - vP)));
      float body = thick * thick * (1.0 - vAlong) * smoothstep(0.0, 0.05, vAlong);
      vec3 c = vC * body * 1.3 + vec3(1.0, 0.97, 0.90) * pow(thick, 5.0) * pow(1.0 - vAlong, 3.0) * 0.9;
      gl_FragColor = vec4(c, 1.0);
    }`,
  blending: AdditiveBlending, transparent: true, depthWrite: false,
});
