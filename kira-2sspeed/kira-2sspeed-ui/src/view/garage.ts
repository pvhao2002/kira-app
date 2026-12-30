import { AddEquation, Color, CustomBlending, Group, Mesh, type MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Vector3, Vector4, type Scene, type Texture } from 'three';
import { loadPerson, loadRoom, loadVehicle, type VehicleArt, type Who } from '../art/load';
import type { Pose } from '../sim/car';
import { clamp, damp, lerp, rng } from '../sim/math';
import { air, texture } from './air';
import { AHEAD, Crew, CREW_WIDE, PLACES, type Member } from './crew';
import { buildPodium, STEPS } from './podium';
import { Effects } from './effects';
import { Fleet, type Rider, type Spot } from './fleet';
import { calm, type Stage } from './stage';
import { carOf, FRAMES, riderOf, type Frame } from './vehicle';

/** Where the camera stands. The picture of the room was taken from exactly here, looking the same way. */
const EYE = new Vector3(1.1, 1.75, 7.6);
const LOOK = new Vector3(0, 0.95, 0);
const AWAY = EYE.distanceTo(LOOK);
/** Half width and height of the room's picture, one metre in front of the camera, and how far its floor is drawn on below it. */
const ROOM = { w: 1.25, h: 0.9, below: 0.9 };

/** What the vehicle does while it is being looked at. */
export type Act = 'rest' | 'smoke' | 'flame' | 'glow';

/** Coloured lamps over the dance floor: hue, how far out and how fast each one circles. */
const LAMPS = [[0.93, 1.5, 0.9], [0.52, 2.1, -0.7], [0.13, 1.1, 1.3], [0.74, 2.6, 0.5]] as const;

const SHREDS = [0xffc526, 0xe5341f, 0x2fa8ff, 0x46d16a, 0xff6fae, 0xffffff];

/** Takes a group of plain meshes out of the graphics memory. */
function free(group: Group): void {
  for (const it of group.children as Mesh<PlaneGeometry, MeshBasicMaterial[]>[]) {
    it.geometry.dispose();
    for (const m of it.material) {
      m.map?.dispose();
      m.dispose();
    }
  }
}

const SPOT: Spot = { s: 0, d: 0, tx: 0, tz: 1, wall: 9 };

/** The workshop: behind the menu, where vehicles and riders are dressed, where a room meets and where it dances. */
export class Garage {
  readonly scene: Scene;

  private readonly air = air();
  private readonly room: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly floor: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly effects: Effects;
  private readonly car = new Group();
  private fleet: Fleet | null = null;
  private crew: Crew | null = null;
  /** People are on their way here. */
  private coming = false;
  /** Who stands here instead of the vehicle. */
  private members: readonly Member[] | null = null;
  /** One person alone, to be looked at from close by (their clothes or their face), and the way they are turned. */
  private close: false | 'clothes' | 'face' = false;
  private turned = AHEAD;
  /** The steps for the first three of a cup, while somebody stands on them. */
  private podium: Group | null = null;
  private shred = 0;
  /** Seconds since the music began, null when nobody dances. */
  private beat: number | null = null;
  private party = 0;
  private tell: ((x: number[], y: number[]) => void) | null = null;
  private readonly placesX: number[] = [];
  private readonly placesY: number[] = [];
  private frameOf: Frame | null = null;
  /** The look that was asked for last; its files may still be on the way. */
  private wanted = '';
  private act: Act = 'rest';
  private dusk = 0;
  /** Radians per second the vehicle turns by itself. */
  private readonly idle = calm() ? 0 : 0.3;
  private spin = this.idle;
  private puff = 0;
  private place = { left: 0, top: 0, width: 1, height: 1 };
  /** Where the vehicle stands on the screen (shares of its size off the centre) and how many metres fit from top to bottom. */
  private readonly aim = { x: 0, y: 0, tall: 4 };
  private readonly at = { x: 0, y: 0, tall: 4 };
  private readonly random = rng(23);
  private readonly pose: Pose = {
    x: 0, y: 0, z: 0, yaw: 0.62, dir: 0, speed: 0, steer: 0, vy: 0, airborne: false, drifting: false, driftSide: 1, nitroT: 0, boostT: 0, road: 0,
  };
  private readonly sky = new Vector3(0.74, 0.77, 0.82);
  private readonly lamp = new Vector3(1.05, 1.0, 0.92);
  private readonly above = new Vector3(-0.38, 0.86, 0.34).normalize();
  private readonly rim = new Color();
  private readonly next = new Color();
  private readonly glow = new Vector3();

  constructor(private readonly stage: Stage) {
    this.scene = stage.scene();
    const a = this.air;
    a.uSun.value.copy(this.above);
    a.uHaze.value.set(0, 1);
    const down = 1 + ROOM.below / (2 * ROOM.h);
    this.room = new Mesh(new PlaneGeometry(2 * ROOM.w, 2 * ROOM.h * down).translate(0, -ROOM.below / 2, 0), new ShaderMaterial({
      uniforms: { map: { value: null }, uDim: { value: new Color(1, 1, 1) }, uBare: { value: new Color(0x20242a) } },
      vertexShader: `varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - (1.0 - uv.y) * ${down.toFixed(3)}); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 uDim, uBare; varying vec2 vUv;
        void main() { vec4 t = texture2D(map, vUv); gl_FragColor = vec4(mix(uBare, t.rgb, t.a) * uDim, 1.0); }`,
      depthWrite: false, depthTest: false,
    }));
    // Far enough to be behind everything, and just as large in the picture.
    this.room.scale.setScalar(300);
    this.room.position.copy(LOOK).sub(EYE).normalize().multiplyScalar(300).add(EYE);
    this.room.lookAt(EYE);
    this.room.renderOrder = -2;
    this.room.frustumCulled = false;
    this.floor = new Mesh(new PlaneGeometry(16, 16).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: { uMask: a.uMask, uMaskAt: a.uMaskAt, uLamps: { value: LAMPS.map(() => new Vector4()) }, uColors: { value: LAMPS.map(() => new Color()) } },
      vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform sampler2D uMask; uniform vec3 uMaskAt; uniform vec4 uLamps[${LAMPS.length}]; uniform vec3 uColors[${LAMPS.length}]; varying vec3 vP;
        void main() {
          vec2 u = (vP.xz - uMaskAt.xy) * uMaskAt.z + 0.5;
          vec4 m = vec4(0.0);
          for (int i = 0; i < 8; i++) { float k = float(i) * 0.7854; m += texture2D(uMask, u + 0.0035 * vec2(cos(k), sin(k))) * 0.125; }
          float dark = 1.0 - (1.0 - 0.42 * m.r) * (1.0 - 0.72 * m.g);
          vec3 light = vec3(0.0);
          for (int i = 0; i < ${LAMPS.length}; i++) { vec2 q = (vP.xz - uLamps[i].xy) / uLamps[i].z; light += uColors[i] * uLamps[i].w * smoothstep(1.0, 0.15, length(q)); }
          gl_FragColor = vec4(light * (1.0 - dark * 0.85), dark);
        }`,
      transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    }));
    this.floor.position.y = 0.002;
    this.floor.renderOrder = -1;
    this.effects = new Effects(1, 1, stage);
    this.scene.add(this.room, this.floor, this.car, this.effects.group);
    void this.furnish();
  }

  /** The room arrives a little later than the menu. */
  private async furnish(): Promise<void> {
    try {
      const { room, dome } = await loadRoom();
      const t: Texture = texture(room, { data: true });
      this.room.material.uniforms.map.value = t;
      this.air.uDome.value = texture(dome, { data: true, repeat: true });
    } catch (e) {
      console.error(e); // the vehicle stands in the dark, everything else works
    }
  }

  show({ look, name }: Rider): void {
    const key = `${look.join()} ${name}`;
    if (key === this.wanted) return;
    this.wanted = key;
    const { model } = carOf(look);
    void loadVehicle(model, 'hi').then((art) => {
      if (this.wanted === key) this.dress({ look, name }, model, art);
    }).catch((e: unknown) => {
      console.error(e);
      this.wanted = '';
    });
  }

  /** Tells where everybody's name goes, in CSS pixels: now, and whenever that changes. */
  tellPlaces(tell: ((x: number[], y: number[]) => void) | null): void {
    this.tell = tell;
    this.placesX.length = 0;
  }

  /** People take the place of the vehicle; null sends them away. */
  gather(members: readonly Member[] | null): void {
    this.receive(members, false);
  }

  /** One person takes the place of the vehicle, to be looked at from close by; `gather(null)` ends it. */
  model(member: Member, close: 'clothes' | 'face'): void {
    this.receive([member], close);
  }

  /** The first three of a cup on their steps, with whoever looks on; `gather(null)` ends it. */
  crown(members: readonly Member[]): void {
    this.receive(members, false, true);
  }

  private receive(members: readonly Member[] | null, close: Garage['close'], crowned = false): void {
    const changed = !this.members !== !members || this.close !== close || crowned !== (this.podium !== null);
    if (crowned && !this.podium) this.scene.add((this.podium = buildPodium()));
    else if (!crowned && this.podium) {
      this.scene.remove(this.podium);
      free(this.podium);
      this.podium = null;
    }
    if (close && !this.close) this.turned = AHEAD;
    this.members = members;
    this.close = close;
    if (!members) this.beat = null;
    this.arrange();
    if (changed) this.measure();
    void this.invite();
  }

  /** Everyone takes their place as soon as the files of all of them are here. */
  private arrange(): void {
    const { crew, members } = this;
    if (crew && (members ?? []).every((m) => crew.knows(riderOf(m.look)))) crew.set(members ?? [], this.close ? this.turned : null, this.podium ? STEPS : PLACES);
  }

  /** Whoever is asked for comes first, the others and the vehicle while nobody waits for them. */
  private async invite(): Promise<void> {
    const missing = (['nam', 'nu'] as const).filter((who) => !this.crew?.knows(who));
    if (this.coming || !missing.length) return;
    this.coming = true;
    const bring = async (who: Who): Promise<void> => {
      const art = await loadPerson(who, this.stage.detail > 0 ? 0 : 1);
      if (!this.crew) {
        this.crew = new Crew(this.air, this.stage.detail > 0, this.stage.smooth);
        this.scene.add(this.crew.group);
      }
      this.crew.learn(who, art);
      this.arrange();
    };
    const asked = missing.filter((who) => this.members?.some((m) => riderOf(m.look) === who));
    try {
      await Promise.all(asked.map(bring));
      await Promise.all(missing.filter((who) => !asked.includes(who)).map(bring));
    } catch (e) {
      console.error(e); // an empty workshop, the names are still there
    }
    this.coming = false;
    if (!this.wanted && this.members) this.show(this.members[0]);
  }

  /** Music on: the lamps go down and the coloured ones up. */
  dance(on: boolean): void {
    this.beat = on ? 0 : null;
  }

  private dress(rider: Rider, model: string, art: VehicleArt): void {
    this.fleet?.dispose();
    this.car.clear();
    this.fleet = new Fleet([rider], { hi: new Map([[model, art]]), lo: new Map() }, Math.max(1, this.stage.detail), this.air, false, this.stage.spot, null, false);
    this.frameOf = FRAMES[carOf(rider.look).model];
    this.car.add(this.fleet.group);
    this.measure();
    void this.invite();
  }

  /** The page leaves this rectangle (CSS pixels) free for the vehicle. */
  stand(r: { left: number; top: number; width: number; height: number }, jump = false): void {
    this.place = { left: r.left, top: r.top, width: r.width, height: r.height };
    this.measure();
    if (jump) Object.assign(this.at, this.aim);
  }

  private measure(): void {
    const { width: w, height: h } = this.stage;
    const { aim, place: r } = this;
    const f = this.frameOf;
    // Metres to show across and up, and how far the middle of that lies above the spot the camera looks at. Somebody alone is seen from
    // the chest up for their face; for their clothes from head to foot where there is room for it, otherwise down to the knees. People in
    // a room carry their names above their heads.
    const [wide, high, lift] = this.close === 'face' ? [0.66, 0.68, 0.52]
      : this.close ? (r.height > 430 ? [1.3, 1.95, -0.07] : [1.1, 1.42, 0.19])
      : this.podium ? [3.9, 3.3, 0.42]
      : this.members ? [CREW_WIDE, 3.05, 0.17]
      : f ? [f.two ? 2.5 : f.half.l * 2.05, f.two ? 2.25 : 2.5, 0]
      : [5.4, 2.6, 0];
    aim.x = (r.left + r.width / 2) / w - 0.5;
    aim.tall = clamp(Math.max((wide * h) / Math.max(1, r.width), (high * h) / Math.max(1, r.height)), this.close ? 0.7 : 2.4, 13);
    aim.y = (r.top + r.height / 2) / h - 0.5 + lift / aim.tall;
    // Never look past the edge of the room's picture. Tall phones see more floor than it has; there the last of it goes on.
    const half = aim.tall / 2 / AWAY;
    const most = (reach: number, seen: number): number => Math.max(0, ((reach * 0.98) / seen - 1) / 2);
    aim.x = clamp(aim.x, -most(ROOM.w, (half * w) / h), most(ROOM.w, (half * w) / h));
    aim.y = clamp(aim.y, -most(ROOM.h + ROOM.below, half), most(ROOM.h, half));
  }

  /** Takes the camera back from a race. */
  enter(): void {
    this.scene.add(this.stage.camera);
  }

  play(act: Act): void {
    this.act = act;
  }

  /** The player drags the vehicle, or whoever stands there alone, round. */
  drag(dx: number): void {
    if (this.close) {
      this.turned += dx * 0.011;
      this.crew?.turn(this.turned);
      return;
    }
    this.pose.yaw += dx * 0.009;
    this.spin = clamp(dx * 0.35, -4, 4);
  }

  frame(dt: number): void {
    const { stage, pose, effects, air: a } = this;
    const { camera } = stage;
    this.spin += (this.idle - this.spin) * damp(1.2, dt);
    pose.yaw = pose.dir = (pose.yaw + this.spin * dt) % (Math.PI * 2);
    pose.nitroT = this.act === 'flame' ? 1 : 0;
    // Wheels spin on the spot while the smoke is shown.
    pose.speed += ((this.act === 'smoke' ? 17 : 0) - pose.speed) * damp(5, dt);

    // Lamps, flames and smoke want the lights turned down.
    const people = this.members !== null;
    this.dusk += ((this.act === 'rest' || people ? 0 : 1) - this.dusk) * damp(3.5, dt);
    const dim = lerp(1, 0.34, this.dusk);
    (this.room.material.uniforms.uDim.value as Color).setScalar(lerp(1, 0.42, this.dusk));
    a.uSky.value.copy(this.sky).multiplyScalar(dim);
    a.uSunCol.value.copy(this.lamp).multiplyScalar(dim);
    a.uSun.value.copy(this.above);
    a.uHaze.value.y = lerp(1.05, 0.8, this.dusk);
    if (this.beat !== null) this.beat += dt;
    this.party += ((this.beat === null ? 0 : 1) - this.party) * damp(4, dt);
    this.lights();

    this.car.visible = !people;
    if (people && this.crew) {
      this.crew.update(dt, this.beat);
      this.crew.shadows(stage.renderer);
    }
    if (this.podium && this.crew) this.confetti(dt);
    if (this.fleet && !people) {
      this.fleet.begin(dt);
      this.fleet.place(0, pose, dt, SPOT, 0);
      this.fleet.commit();
      this.fleet.shadows(stage.renderer, pose, 0);
      if (this.act === 'smoke' && this.frameOf) this.burnout(dt, this.frameOf);
    }

    const { at, aim } = this;
    const glide = damp(6, dt);
    at.x += (aim.x - at.x) * glide;
    at.y += (aim.y - at.y) * glide;
    at.tall += (aim.tall - at.tall) * glide;
    camera.position.copy(EYE);
    camera.lookAt(LOOK);
    camera.fov = (2 * Math.atan(at.tall / 2 / AWAY) * 180) / Math.PI;
    camera.setViewOffset(stage.width, stage.height, -at.x * stage.width, -at.y * stage.height, stage.width, stage.height);
    camera.updateMatrixWorld();
    this.point();
    effects.update(dt, stage.pixels, camera.fov);
  }

  /** Coloured light while they dance: pools on the floor, and a rim on everyone that changes sides with every bar. */
  private lights(): void {
    const { party, air: a, floor, room } = this;
    const t = this.beat ?? 0;
    const pulse = 0.72 + 0.28 * Math.exp(-3.2 * ((t * 2) % 1));
    const { uLamps, uColors } = floor.material.uniforms as { uLamps: { value: Vector4[] }; uColors: { value: Color[] } };
    LAMPS.forEach(([hue, out, speed], i) => {
      const turn = t * speed + i * 1.7;
      uLamps.value[i].set(Math.sin(turn) * out * 1.25, 0.3 + Math.cos(turn) * out * 0.8, 1.5, party * pulse);
      uColors.value[i].setHSL((hue + t * 0.03) % 1, 1, 0.5).multiplyScalar(0.55);
    });
    if (party < 0.01) return;
    const bar = Math.floor(t);
    const mix = clamp((t - bar) * 5, 0, 1);
    this.rim.setHSL((0.93 + (bar - 1) * 0.38) % 1, 0.9, 0.6).lerp(this.next.setHSL((0.93 + bar * 0.38) % 1, 0.9, 0.6), mix);
    const side = lerp(bar % 2 ? 1 : -1, bar % 2 ? -1 : 1, mix);
    a.uSun.value.set(side * 0.75, 0.62, 0.35).normalize().lerp(this.above, 1 - party).normalize();
    a.uSunCol.value.lerp(this.glow.set(this.rim.r, this.rim.g, this.rim.b).multiplyScalar(2.1 * pulse), party);
    a.uSky.value.lerp(this.glow.set(0.42, 0.40, 0.52), party);
    (room.material.uniforms.uDim.value as Color).lerp(this.next.setRGB(0.36 + 0.20 * this.rim.r, 0.34 + 0.16 * this.rim.g, 0.42 + 0.22 * this.rim.b), party);
  }

  /** Works out where the names go, once the camera stands still or moves. */
  private point(): void {
    const { tell, members, stage, placesX, placesY } = this;
    if (!tell || !members) return;
    let moved = placesX.length !== members.length;
    placesX.length = placesY.length = members.length;
    for (let i = 0; i < members.length; i++) {
      const [x, z, y = 0] = (this.podium ? STEPS : PLACES)[i];
      this.glow.set(x, y + (z > 0 ? 1.92 : 2.27), z).project(stage.camera);
      const [px, py] = [(this.glow.x * 0.5 + 0.5) * stage.width, (0.5 - this.glow.y * 0.5) * stage.height];
      moved ||= Math.abs(px - placesX[i]) > 0.3 || Math.abs(py - placesY[i]) > 0.3;
      placesX[i] = px;
      placesY[i] = py;
    }
    if (moved) tell(placesX, placesY);
  }

  /** Paper of all colours comes down on the winners. */
  private confetti(dt: number): void {
    const { random } = this;
    this.shred += dt * 34;
    while (this.shred > 1) {
      this.shred--;
      this.effects.particles.emit((random() - 0.5) * 4.6, 3.1, (random() - 0.4) * 2.4, (random() - 0.5) * 0.5, -0.9 - random() * 0.5, (random() - 0.5) * 0.4, 2.6, 0.075, 0, SHREDS[Math.floor(random() * SHREDS.length)], 0.6);
    }
  }

  private burnout(dt: number, f: Frame): void {
    const { random, pose } = this;
    const [sin, cos] = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
    this.puff += dt * 26;
    while (this.puff > 1) {
      this.puff--;
      const side = f.two ? 0 : random() < 0.5 ? f.track : -f.track;
      this.effects.particles.emit(
        cos * side + sin * f.rear, 0.15, -sin * side + cos * f.rear,
        -sin * (2 + random() * 2.5) + (random() - 0.5) * 2, 0.8 + random() * 1.4, -cos * (2 + random() * 2.5) + (random() - 0.5) * 2,
        0.9 + random() * 0.7, 0.5 + random() * 0.3, 1.3, this.fleet!.smoke(0),
      );
    }
  }

  /** Gives the camera back to the race. */
  leave(): void {
    this.crew?.rest();
    this.stage.camera.clearViewOffset();
  }
}
