import { Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, type Scene } from 'three';
import type { Look } from '../shop/catalog';
import type { Pose } from '../sim/car';
import { clamp, damp, lerp, rng } from '../sim/math';
import { shapeOf } from './car-model';
import { Effects } from './effects';
import { Fleet } from './fleet';
import { Kit, mix, Panels, tone, type V } from './kit';
import { pick } from './props';
import { fixed, flat } from './site';
import { calm, type Stage } from './stage';
import { SIGNS, signTexture, signUv } from './textures';
import { disposeAll, FONT } from './world';

/** Metres from the camera to the car. */
const AWAY = 9.4;

/** What the car does while it is being looked at. */
export type Act = 'rest' | 'smoke' | 'flame' | 'glow';

const DAY = new Color(0xa9dcf2);
const DUSK = new Color(0x54407e);
const SUN = new Color(0xfff1d2);
const LAMP = new Color(0xffc27a);

/** The street in front of the repair shop: behind the menu, and where cars are bought and dressed. */
export class Garage {
  readonly scene: Scene;

  private readonly sky = new Color(DAY);
  private readonly sun = new DirectionalLight(SUN, 3.2);
  private readonly air = new HemisphereLight(0xdff2ff, 0xb58b52, 1.7);
  private readonly effects: Effects;
  private readonly car = new Group();
  private fleet: Fleet | null = null;
  private shape: ReturnType<typeof shapeOf>['wheels'] | null = null;
  private act: Act = 'rest';
  private dusk = 0;
  /** Radians per second the car turns by itself. */
  private readonly idle = calm() ? 0 : 0.35;
  private spin = this.idle;
  private puff = 0;
  /** Where the car stands on the screen (shares of its size off the centre) and how many metres fit from top to bottom. */
  private readonly aim = { x: 0, y: 0, tall: 6 };
  private readonly at = { x: 0, y: 0, tall: 6 };
  private readonly random = rng(23);
  private readonly pose: Pose = {
    x: 0, y: 0, z: 0, yaw: -0.72, dir: 0, speed: 0, steer: 0, vy: 0, airborne: false, drifting: false, driftSide: 1, nitroT: 0, boostT: 0, road: 0,
  };

  constructor(private readonly stage: Stage) {
    this.scene = stage.scene(null);
    this.scene.background = this.sky;
    this.sun.position.set(-5, 7, 8);
    this.effects = new Effects(1, 1, stage.spot);
    this.scene.add(fixed(this.sun), fixed(this.air), street(), this.car, this.effects.group);
  }

  show(look: Look): void {
    this.fleet?.dispose();
    this.car.clear();
    this.fleet = new Fleet([look], 1, this.stage.spot, false, null);
    this.shape = this.fleet.shape(0).wheels;
    this.car.add(this.fleet.group);
  }

  /** The page leaves this rectangle (CSS pixels) free for the car. */
  stand(r: { left: number; top: number; width: number; height: number }, jump = false): void {
    const { width: w, height: h } = this.stage;
    const { aim } = this;
    aim.x = (r.left + r.width / 2) / w - 0.5;
    aim.y = (r.top + r.height / 2) / h - 0.5;
    aim.tall = clamp(Math.max((5.4 * h) / Math.max(1, r.width), (3 * h) / Math.max(1, r.height)), 5.4, 15);
    if (jump) Object.assign(this.at, aim);
  }

  /** Takes the camera back from a race. */
  enter(): void {
    this.scene.add(this.stage.camera);
  }

  play(act: Act): void {
    this.act = act;
  }

  /** The player drags the car round. */
  drag(dx: number): void {
    this.pose.yaw += dx * 0.009;
    this.spin = clamp(dx * 0.35, -4, 4);
  }

  frame(dt: number): void {
    const { stage, pose, effects } = this;
    const { camera } = stage;
    this.spin += (this.idle - this.spin) * damp(1.2, dt);
    pose.yaw = pose.dir = (pose.yaw + this.spin * dt) % (Math.PI * 2);
    pose.nitroT = this.act === 'flame' ? 1 : 0;
    // Wheels spin on the spot while the smoke is shown.
    pose.speed += ((this.act === 'smoke' ? 17 : 0) - pose.speed) * damp(5, dt);

    // Lamps, flames and smoke want an evening.
    this.dusk += ((this.act === 'rest' ? 0 : 1) - this.dusk) * damp(3.5, dt);
    this.sky.lerpColors(DAY, DUSK, this.dusk);
    this.sun.intensity = lerp(3.2, 0.75, this.dusk);
    this.sun.color.lerpColors(SUN, LAMP, this.dusk);
    this.air.intensity = lerp(1.7, 0.75, this.dusk);

    if (this.fleet) {
      this.fleet.begin(dt);
      this.fleet.place(0, pose, dt);
      this.fleet.commit();
      if (this.act === 'smoke' && this.shape) this.burnout(dt);
    }

    const { at, aim } = this;
    const glide = damp(6, dt);
    at.x += (aim.x - at.x) * glide;
    at.y += (aim.y - at.y) * glide;
    at.tall += (aim.tall - at.tall) * glide;
    camera.position.set(1.1, 2.15, AWAY);
    camera.lookAt(0, 0.9, 0);
    camera.fov = (2 * Math.atan(at.tall / 2 / AWAY) * 180) / Math.PI;
    camera.setViewOffset(stage.width, stage.height, -at.x * stage.width, -at.y * stage.height, stage.width, stage.height);
    effects.update(dt, stage.pixels, camera.fov);
  }

  private burnout(dt: number): void {
    const { rear, x } = this.shape!;
    const { random, pose } = this;
    const [sin, cos] = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
    this.puff += dt * 26;
    while (this.puff > 1) {
      this.puff--;
      const side = random() < 0.5 ? x : -x;
      this.effects.particles.emit(
        -cos * side + sin * rear, 0.2, sin * side + cos * rear,
        -sin * (2 + random() * 2.5) + (random() - 0.5) * 2, 0.8 + random() * 1.4, -cos * (2 + random() * 2.5) + (random() - 0.5) * 2,
        0.9 + random() * 0.7, 0.7 + random() * 0.4, 1.5, this.fleet!.smoke(0),
      );
    }
  }

  /** Gives the camera back to the race. */
  leave(): void {
    this.stage.camera.clearViewOffset();
  }

  dispose(): void {
    this.fleet?.dispose();
    disposeAll(this.scene);
  }
}

// --- the street ----------------------------------------------------------------------------------------------------------

const WALL = 0xf0b63c;
const BACK = -4.6;

function street(): Group {
  const group = new Group();
  const k = new Kit().at(0, 0, 0);
  const rand = rng(8);
  // Local x points left on the screen here (see Kit); everything below is mirrored accordingly.
  const wide = 42;
  k.quad([wide, 0, 16], [-wide, 0, 16], [-wide, 0, -2.4], [wide, 0, -2.4], 0x7b808a, 0x6c717c);
  for (let i = -11; i <= 11; i++) k.quad([i * 3.4 + 0.9, 0.01, 4.35], [i * 3.4 - 0.9, 0.01, 4.35], [i * 3.4 - 0.9, 0.01, 4.2], [i * 3.4 + 0.9, 0.01, 4.2], 0xf5e7b8);
  // Kerb in red and white, pavement tiles.
  for (let i = -28; i < 28; i++) k.box(i * 1.5 + 0.75, 0, -2.52, 1.5, 0.2, 0.26, i % 2 ? 0xd3231f : 0xf6f8fa);
  for (let i = -63; i < 63; i++) {
    for (let j = 0; j < 3; j++) {
      const c = (i + j) % 2 ? 0xc4796a : 0xcfc5b6;
      const [x0, z0] = [i * 0.66, -2.65 - j * 0.66];
      k.quad([x0 + 0.66, 0.2, z0], [x0, 0.2, z0], [x0, 0.2, z0 - 0.66], [x0 + 0.66, 0.2, z0 - 0.66], tone(c, 0.96 + rand() * 0.08));
    }
  }

  // Yellow plaster with a dark foot and a tiled eave.
  k.quad([wide, 0.2, BACK], [-wide, 0.2, BACK], [-wide, 1.05, BACK], [wide, 1.05, BACK], 0x8e5f34, 0xa9743d);
  k.quad([wide, 1.05, BACK], [-wide, 1.05, BACK], [-wide, 4.7, BACK], [wide, 4.7, BACK], tone(WALL, 0.93), tone(WALL, 1.1));
  k.box(0, 1.0, BACK, wide * 2, 0.1, 0.16, 0xf7d27a);
  for (let i = -wide; i < wide; i++) {
    const c = pick([0xa84a30, 0xb85636, 0x9c422b], rand);
    k.quad([i + 0.96, 4.42, BACK + 1], [i + 0.04, 4.42, BACK + 1], [i + 0.04, 5.3, BACK - 0.6], [i + 0.96, 5.3, BACK - 0.6], tone(c, 0.85), c);
  }
  k.quad([-wide, 4.42, BACK + 1], [wide, 4.42, BACK + 1], [wide, 4.7, BACK], [-wide, 4.7, BACK], 0x6b3a26);

  shutter(k, 0, 5.4, 3.3);
  window_(k, 5.3, 1.35);
  window_(k, -5.6, 1.35);
  window_(k, -9.3, 1.35);
  window_(k, 13.6, 1.35);
  window_(k, 17.4, 1.35);
  tyres(k, -3.75, BACK + 0.75, 3);
  tyres(k, -4.55, BACK + 0.6, 1);
  stools(k, 6.2, -3.5);
  milestone(k, -7.1, -3.1, 0.2);
  bougainvillea(k, 8.4, rand);
  pole(k, 9.6);
  group.add(fixed(flat(k)));

  const p = new Panels();
  const sign = (word: (typeof SIGNS)[number], x: number, y: number, w: number, h: number, z: number, ink: number): void =>
    // World x runs the other way round from the kit's.
    p.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], signUv(SIGNS.indexOf(word)), ink);
  sign('SỬA XE', 0, 3.4, 2.3, 1.15, BACK + 0.33, 0xfff3d0);
  sign('VÁ LỐP', 4.15, 2.12, 0.98, 0.49, BACK + 0.2, 0xd3231f);
  const letters = new Mesh(p.geometry()!, new MeshBasicMaterial({ map: signTexture(FONT), vertexColors: true, transparent: true, depthWrite: false }));
  group.add(fixed(letters));
  return group;
}

function shutter(k: Kit, x: number, w: number, h: number): void {
  k.box(x, 0.2, BACK + 0.02, w + 0.5, h + 0.3, 0.12, 0xe8dfc8);
  const n = 15;
  for (let i = 0; i < n; i++) {
    const y = 0.24 + (i / n) * (h - 0.1);
    const c = mix(0x4f8f8a, 0x67aaa2, (i % 2) * 0.7 + 0.15);
    k.quad([x + w / 2, y, BACK + 0.13], [x - w / 2, y, BACK + 0.13], [x - w / 2, y + h / n, BACK + 0.09], [x + w / 2, y + h / n, BACK + 0.09], tone(c, 1.06), tone(c, 0.82));
  }
  k.box(x, 0.2, BACK + 0.16, w, 0.12, 0.1, 0x35605c);
  // Board above the door.
  k.box(x, 3.62, BACK + 0.16, w + 0.3, 0.76, 0.24, 0x0b4ea2, 0x2a6bc0, true);
  // The other sign, painted on a plank.
  k.box(-4.15, 2.16, BACK + 0.1, 1.15, 0.42, 0.08, 0xf6f8fa, 0xffffff, true);
}

function window_(k: Kit, x: number, y: number): void {
  const [w, h] = [1.7, 1.9];
  k.box(x, y - 0.12, BACK + 0.06, w + 0.34, h + 0.3, 0.12, 0xf7e2b0, 0xfff0cc, true);
  for (const s of [-1, 1]) {
    const cx = x + (s * w) / 4;
    k.box(cx, y, BACK + 0.12, w / 2 - 0.05, h, 0.1, 0x2f7a5c);
    for (let i = 0; i < 8; i++) {
      const sy = y + 0.14 + i * 0.21;
      k.quad([cx + 0.31, sy, BACK + 0.19], [cx - 0.31, sy, BACK + 0.19], [cx - 0.31, sy + 0.14, BACK + 0.175], [cx + 0.31, sy + 0.14, BACK + 0.175], 0x4a9c78, 0x276a4f);
    }
  }
}

function tyres(k: Kit, x: number, z: number, count: number): void {
  for (let i = 0; i < count; i++) {
    k.lathe(x + (i % 2) * 0.05, 0.2 + i * 0.24, z, [
      [0.34, 0.02, 0x23262d], [0.42, 0.06, 0x2c3038], [0.42, 0.18, 0x343943], [0.34, 0.23, 0x3a404a], [0.2, 0.2, 0x15171c], [0, 0.12, 0x101216],
    ], 12);
  }
}

/** Red plastic stools round a low table with a glass of iced tea. */
function stools(k: Kit, x: number, z: number): void {
  const stool = (sx: number, sz: number, c: number, h: number, w: number): void => {
    k.box(sx, 0.2 + h - 0.06, sz, w, 0.06, w, c, tone(c, 1.12), true);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(sx + a * w * 0.4, 0.2, sz + b * w * 0.4, 0.06, h - 0.06, 0.06, tone(c, 0.85));
  };
  stool(x, z, 0x2f6fd0, 0.5, 0.62);
  stool(x + 0.72, z + 0.12, 0xd3231f, 0.36, 0.38);
  stool(x - 0.66, z + 0.2, 0xd3231f, 0.36, 0.38);
  stool(x + 0.1, z + 0.62, 0xd3231f, 0.36, 0.38);
  k.lathe(x - 0.08, 0.7, z + 0.05, [[0.05, 0, 0xc88a3a], [0.07, 0.15, 0xe0a85a], [0, 0.15, 0xf6e6c0]], 7);
}

/** The red-capped kilometre stone of Vietnamese roads. */
function milestone(k: Kit, x: number, z: number, y: number): void {
  const [w, h, d] = [0.5, 0.58, 0.22];
  const n = 8;
  const arc = (i: number): V => [x + Math.cos((i / n) * Math.PI) * (w / 2), y + h + Math.sin((i / n) * Math.PI) * (w / 2), 0];
  k.box(x, y, z, w, h, d, 0xf6f8fa);
  for (let i = 0; i < n; i++) {
    const [a, b] = [arc(i), arc(i + 1)];
    k.tri([a[0], a[1], z + d / 2], [b[0], b[1], z + d / 2], [x, y + h, z + d / 2], 0xd3231f);
    k.quad([a[0], a[1], z - d / 2], [b[0], b[1], z - d / 2], [b[0], b[1], z + d / 2], [a[0], a[1], z + d / 2], 0xe23a34);
  }
}

function bougainvillea(k: Kit, x: number, rand: () => number): void {
  for (let i = 0; i < 34; i++) {
    const a = rand() * 3.4 - 1.7;
    const y = 4.9 - Math.abs(a) * 0.5 - rand() * 1.7;
    const c = rand() < 0.7 ? pick([0xe0357f, 0xf0559a, 0xc92a70], rand) : 0x3f8a4a;
    k.lathe(x + a, y, BACK + 0.35 + rand() * 0.5, [[0.12, 0, tone(c, 0.7)], [0.3, 0.16, c], [0, 0.4, tone(c, 1.15)]], 5, { by: 0.2, random: rand });
  }
}

/** Power pole and its tangle of cables. */
function pole(k: Kit, x: number): void {
  k.box(x, 0, -3.1, 0.3, 9, 0.3, 0xa8a69e);
  k.box(x, 5.7, -3.1, 1.5, 0.12, 0.14, 0x7d7a72);
  for (let c = 0; c < 6; c++) {
    const y = 5.5 + c * 0.13;
    const at = (f: number): V => [x - f * 32, y - Math.sin(f * Math.PI) * (0.55 + c * 0.13), -3.1 + (c % 3) * 0.14];
    for (let i = 0; i < 10; i++) {
      const [a, b] = [at(i / 10), at((i + 1) / 10)];
      k.quad([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1] + 0.035, b[2]], [a[0], a[1] + 0.035, a[2]], 0x2a2c33);
    }
  }
}
