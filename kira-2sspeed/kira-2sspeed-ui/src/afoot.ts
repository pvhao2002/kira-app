import type { Pack } from './art/unpack';
import type { NearArt, PassersArt, PeopleArt, StreetArt, WalkHead } from './art/load';
import type { Act } from './art/motion';
import type { Keys, Mode } from './input';
import { CALLED, lineFor } from './play/talk';
import { Road } from './road';
import type { Pose } from './sim/car';
import { Foot, RUN, WALK, type Want } from './sim/foot';
import { Door, doorAt, gatesOf, stepOut, type Gate, type Spot } from './sim/gates';
import { MAPS } from './sim/maps';
import { clamp, lerp } from './sim/math';
import { Passers, PEOPLE, PROMENADES, type Person, type Shown } from './sim/passers';
import { distance, PLACES } from './sim/places';
import { Regulars, REGULARS, type Regular } from './sim/regulars';
import { Solid } from './sim/solid';
import { ahead } from './sim/tour';
import { STREAM, Traffic, type Body } from './sim/traffic';
import type { Sound } from './sound';
import { WalkHud } from './ui/walkhud';
import { Bubbles } from './view/bubbles';
import { Fleet, type Rider } from './view/fleet';
import { GatesView } from './view/gates';
import { PassersView } from './view/passers';
import { STEPS, type Governor } from './view/quality';
import { Shoulder } from './view/shoulder';
import type { Stage } from './view/stage';
import { RACING } from './view/street';
import { TrafficView } from './view/traffic';
import { Walker } from './view/walker';

export interface AfootSetup {
  map: number;
  me: Rider;
  /** One of `PLACES[map]` to begin at. */
  from: number;
  /** Comes out of the gate at that place. */
  through: boolean;
  /** Places here that the player has been to; they are added as they are reached. */
  been: Set<number>;
  tet: boolean;
  touch: boolean;
  /** Told how to walk. */
  fresh: boolean;
  art: { street: StreetArt; near: NearArt | null; close: Pack<object> | null; passers: PassersArt; regulars: PassersArt; person: PeopleArt; walk: Pack<WalkHead>; traffic: Pack<object> | null };
}

export interface AfootHooks {
  pause(): void;
  photograph(): void;
  places(): void;
  /** The player has come to this one of `PLACES`; what to tell them about it. */
  seen(place: number): string | null;
  /** Close to a gate: the player may go through it soon. */
  nearing(gate: Gate): void;
  /** Through a gate to another street. */
  cross(gate: Gate): void;
}

/** So close to a place one has been there, metres along the road. */
const THERE = 16;
/** Metres from a gate where the street behind it is fetched. */
const SOON = 45;
/** Seconds of darkness on the way to a place far off. */
const FADE = 0.32;
/** How many come, by detail. */
const SHARE = [0.45, 0.75, 1];
/** Metres per second from which on they run rather than walk. */
const TROT = (WALK + RUN) / 2;
/** Seconds somebody turns to the player for, and a wave takes. */
const [CHAT, WAVED] = [4.5, 1.7];
/** Who has nobody sitting on them. */
const NOBODY = { hi: new Map(), lo: new Map() };

/** A walk along a street, in the shoes of one of the drivers. */
export class Afoot extends Road {
  override readonly mode: Mode = 'walk';
  readonly hud: WalkHud;
  protected readonly fleet: Fleet;
  /** Places the player has been to. */
  readonly been: Set<number>;
  private readonly gates: readonly { gate: Gate; at: Spot; door: Door }[];
  private readonly arches: GatesView;
  private next: Gate | null = null;
  private readonly foot: Foot;
  private readonly passers: Passers;
  private readonly crowd: PassersView;
  /** Somebody who sings in the street, somebody who waits: always at the same place. */
  private readonly regulars: Regulars;
  private readonly faces: PassersView;
  private readonly traffic: Traffic | null = null;
  private readonly cars: TrafficView | null = null;
  private readonly walker: Walker;
  private readonly eye: Shoulder;
  private readonly bubbles = new Bubbles(1);
  /** The player for everything that expects a vehicle, and the ground before the camera for the shadows. */
  private readonly body: Pose & { s: number; d: number; i: number };
  private readonly front: Pose;
  private readonly want: Want = { x: 0, z: 0, run: false, leap: false };
  private readonly car: Body = { x: 0, y: 0, z: 0, yaw: 0, slope: 0, s: 0, d: 0, speed: 0 };
  private deed: { act: Act; left: number } | null = null;
  private leap: { t: number; go: (() => void) | null } | null = null;
  /** How often each of them has been spoken to. */
  private readonly told = new Map<number, number>();
  private beat = 0;
  private flew = false;
  private bird = 4;
  private horn = 6;

  constructor(stage: Stage, private readonly keys: Keys, sound: Sound, readonly setup: AfootSetup, private readonly hooks: AfootHooks, governor: Governor) {
    super(stage, sound, setup.map, setup.art.street, 1, { tet: setup.tet, afoot: setup.art }, governor);
    const { map, me, from, art, touch } = setup;
    const { track, scene, street: { air } } = this;
    const { detail, smooth, sharp } = stage;
    const { pack: { head, meshes }, kit } = art.street;
    const { id, name } = MAPS[map];
    const { night } = head;
    const lively = PROMENADES.has(id);
    this.fleet = new Fleet([], NOBODY, detail, air, night, stage.spot, null);
    const { above } = this.fleet;
    const solid = new Solid(head, meshes, kit.meshes, RACING);
    this.regulars = new Regulars(map, track, head, (x, z) => solid.blocks(x, z));
    this.faces = new PassersView(this.regulars, art.regulars, air, above, { night, detail, sharp });
    this.passers = new Passers(track, head, kit.head.crowd, art.passers.pack.head.people.map((p) => p.dyes.length), (x, z) => solid.blocks(x, z) || this.regulars.blocks(x, z), { seed: map + 1, lively, share: SHARE[detail] });
    this.crowd = new PassersView(this.passers, art.passers, air, above, { night, detail, sharp });
    if (art.traffic) {
      this.traffic = new Traffic(map, track, true);
      this.cars = new TrafficView(this.traffic, art.traffic, air, night, above);
      scene.add(...this.cars.meshes);
    }
    this.foot = new Foot(track, head, (x, z) => solid.blocks(x, z) || this.passers.blocks(x, z) || this.regulars.blocks(x, z) || (this.traffic?.blocks(x, z) ?? false));
    this.been = setup.been;
    this.gates = gatesOf(map).map((gate) => {
      const at = doorAt(this.foot, track, head.pave, gate.place, map);
      return { gate, at, door: new Door(at.x, at.z) };
    });
    this.arches = new GatesView(this.gates.map(({ gate, at }) => ({ at, map: gate.to.map, by: gate.by })));
    this.walker = new Walker(air, () => Promise.resolve(art.person), null, above, { fine: detail > 0, smooth, night }, art.walk);
    this.walker.dress(me.look, me.name);
    this.eye = new Shoulder(this.foot.over);
    const pose = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, dir: 0, speed: 0, steer: 0, vy: 0, airborne: false, drifting: false, driftSide: 0, nitroT: 0, boostT: 0, road: 0 });
    this.body = { ...pose(), s: 0, d: 0, i: 0 };
    this.front = pose();
    this.labels.push(this.bubbles.mesh, this.arches.group);
    scene.add(this.crowd.group, this.faces.group, this.walker.group, ...this.labels);
    this.hud = new WalkHud(name, track, touch, { pause: hooks.pause, photograph: hooks.photograph, places: hooks.places, talk: () => this.talk(), wave: () => this.do('wave'), dance: () => this.do('dance') });
    this.put(from, setup.through);
    if (setup.fresh) this.hud.coach();
  }

  /** Nobody else is here. */
  get online(): boolean {
    return false;
  }

  protected get middle(): Pose {
    return this.body;
  }

  set thumbs(_on: boolean) {
    // The stick is part of the page.
  }

  face(n: number): void {
    this.bubbles.say(0, n);
    this.sound.play('pop');
  }

  /** A finger or the mouse moves over the street. */
  look(dx: number, dy: number): void {
    this.eye.turn(dx, dy);
  }

  zoom(factor: number): void {
    this.eye.zoom(factor);
  }

  /** On the pavement in front of a place, or of the gate there. */
  private put(place: number, through = false): void {
    const { foot, track, setup: { map, art } } = this;
    const { s } = PLACES[map][place];
    const at = track.open ? clamp(s, 5, track.length - 5) : s;
    const i = Math.round(at / track.ds) % track.n;
    const gate = through && this.gates.find((g) => g.gate.place === place);
    if (gate) stepOut(foot, gate.at);
    else foot.place(at, track.hw[i] + art.street.pack.head.pave * 0.42);
    this.eye.snap(foot.yaw);
  }

  /** Behind a dark screen. */
  go(place: number): void {
    if (this.leap) return;
    this.leap = { t: 0, go: () => this.put(place) };
    this.hud.dark(true);
  }

  /** Whether the player stands in a gate, or comes close to one. */
  private pass(dt: number): void {
    const { foot, hooks } = this;
    for (const { gate, at, door } of this.gates) {
      if (door.step(dt, foot.x, foot.z) && !this.leap) {
        this.sound.play('pop');
        this.hud.dark(true);
        this.leap = { t: 0, go: () => hooks.cross(gate) };
      }
      if (this.often && gate !== this.next && Math.hypot(at.x - foot.x, at.z - foot.z) < SOON) hooks.nearing((this.next = gate));
    }
  }

  do(act: 'wave' | 'dance'): void {
    if (this.foot.flying) return;
    this.deed = this.deed?.act === act && act === 'dance' ? null : { act, left: act === 'wave' ? WAVED : Infinity };
  }

  talk(): void {
    const { passers, regulars, foot } = this;
    const one = regulars.before(foot.x, foot.z, foot.yaw);
    if (one >= 0) return this.listen(regulars, one, REGULARS[regulars.kind[one]], -1 - one);
    const i = passers.before(foot.x, foot.z, foot.yaw);
    if (i < 0) return this.hud.say('Lại gần ai đó rồi bắt chuyện nhé', 1800);
    passers.greet(i, CHAT);
    this.listen(passers, i, PEOPLE[passers.kind[i]], i);
  }

  /** `key`: which of all people that is. */
  private listen(all: Shown, i: number, who: Person | Regular, key: number): void {
    const { foot, told, setup: { map } } = this;
    foot.yaw = Math.atan2(all.x[i] - foot.x, all.z[i] - foot.z);
    this.do('wave');
    const n = told.get(key) ?? Math.max(0, key);
    told.set(key, n + 1);
    this.hud.hear(CALLED[who], lineFor(who, MAPS[map].id, n));
    this.sound.play('pop');
  }

  // --- simulation -----------------------------------------------------------------------------------------------------------

  protected step(dt: number): void {
    const { foot, want, keys: { walk }, eye: { yaw } } = this;
    const much = Math.hypot(walk.right, walk.on);
    const k = much > 1 ? 1 / much : 1;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const still = this.leap !== null;
    want.x = still ? 0 : (sin * walk.on - cos * walk.right) * k;
    want.z = still ? 0 : (cos * walk.on + sin * walk.right) * k;
    want.run = walk.run;
    want.leap = walk.leap && !still;
    if (this.deed && (much > 0.1 || want.leap)) this.deed = null;
    foot.step(dt, want);
  }

  // --- once per frame -------------------------------------------------------------------------------------------------------

  protected draw(dt: number): void {
    const { foot, walker, passers, traffic, body, front, eye, stage: { camera }, hud } = this;
    this.seconds += dt;
    if (dt > 0) this.pass(dt);
    if (dt > 0 && this.leap) this.fall(this.leap, dt);
    // Gone to another street.
    if (this.dropped) return;
    const ms = this.seconds * 1000;
    traffic?.yield(dt, ms, foot);
    passers.step(this.seconds, dt, foot);
    this.regulars.step(foot);

    body.x = foot.x;
    body.y = foot.y;
    body.z = foot.z;
    body.yaw = body.dir = foot.yaw;
    body.speed = foot.speed;
    body.road = foot.floor;
    body.s = foot.s;
    body.d = foot.d;
    body.i = foot.i;
    this.move(dt);
    walker.walked(foot.way);
    walker.place(foot.x, foot.y, foot.z, foot.yaw, foot.floor, foot.s, foot.d);
    walker.update(dt);

    eye.update(dt, camera, foot);
    front.x = foot.x;
    front.z = foot.z;
    front.yaw = eye.yaw;
    this.crowd.update(this.seconds, camera, STEPS[this.stage.step].far);
    this.faces.update(this.seconds, camera, STEPS[this.stage.step].far);
    this.cars?.update(ms, camera);
    this.arches.update(dt);
    this.bubbles.begin(dt);
    this.bubbles.place(0, foot.x, foot.y + 2.05, foot.z);
    this.scenery(dt, body);
    if (dt > 0) this.hearing(dt);
    this.show();
    hud.tick();
    this.frames++;
  }

  /** What the player's legs and arms do. */
  private move(dt: number): void {
    const { foot, walker, sound } = this;
    if (this.deed && (this.deed.left -= dt) <= 0) this.deed = null;
    const { flying, speed } = foot;
    walker.do(flying ? 'leap' : speed > TROT ? 'run' : speed > 0.25 ? 'walk' : (this.deed?.act ?? 'idle'));
    if (flying && !this.flew) sound.play('hop');
    if (!flying && this.flew) sound.play('jog');
    this.flew = flying;
    // A foot comes down twice a round.
    const steps = Math.floor(foot.way / lerp(0.56, 1.06, clamp((speed - WALK) / (RUN - WALK), 0, 1)));
    if (steps !== this.beat && !flying && speed > 0.3) sound.play(speed > TROT ? 'jog' : 'step');
    this.beat = steps;
  }

  private fall(leap: NonNullable<Afoot['leap']>, dt: number): void {
    leap.t += dt;
    if (leap.go && leap.t >= FADE) {
      leap.go();
      leap.go = null;
      this.hud.dark(false);
    } else if (leap.t >= FADE * 2) this.leap = null;
  }

  /** Whoever is close is heard. */
  private hearing(dt: number): void {
    const { sound, passers, traffic, foot, car } = this;
    if (this.frames % 10 === 0) {
      let people = 0;
      for (let k = 0; k < passers.active; k++) people += Math.max(0, 1 - passers.far[passers.list[k]] / 14);
      let engine = traffic ? 0.08 : 0;
      if (traffic) {
        for (let j = 0; j < traffic.count; j++) {
          const gap = Math.abs(traffic.along(j, this.seconds * 1000) - foot.s);
          if (gap > 40) continue;
          traffic.at(j, this.seconds * 1000, car);
          engine += (STREAM[traffic.kind[j]].long / 3) * Math.max(0, 1 - Math.hypot(car.x - foot.x, car.z - foot.z) / 34) ** 2;
        }
      }
      sound.street(Math.min(1, engine * 0.5), Math.min(1, people / 7));
    }
    const { night, trees } = this.setup.art.street.pack.head;
    if (!night && trees.length > 30 && (this.bird -= dt) < 0) {
      this.bird = 3 + Math.random() * 9;
      sound.play('bird');
    }
    if (traffic && (this.horn -= dt) < 0) {
      this.horn = 8 + Math.random() * 16;
      sound.play('beep');
    }
  }

  private show(): void {
    const { hud, foot, track, been, setup: { map } } = this;
    const all = PLACES[map];
    if (this.often) {
      hud.meet((this.passers.before(foot.x, foot.z, foot.yaw) >= 0 || this.regulars.before(foot.x, foot.z, foot.yaw) >= 0) && !this.leap);
      // Where the player stands already is not where they are going.
      const next = ahead(map, foot.s);
      hud.ahead(next && next.metres < THERE ? ahead(map, foot.s + THERE) : next, been.size, all.length);
      all.forEach(({ s, name }, n) => {
        if (been.has(n) || Math.min(distance(track, s, foot.s), distance(track, foot.s, s)) > THERE) return;
        been.add(n);
        hud.say(this.hooks.seen(n) ?? `Tới ${name} rồi`, 2600);
        this.sound.play('lap');
      });
    }
    if (this.frames % 3) return;
    hud.map.clear();
    all.forEach(({ s }, n) => {
      const i = Math.round(s / track.ds) % track.n;
      hud.map.dot(track.x[i], track.z[i], been.has(n) ? '#2ee06a' : '#fff');
    });
    for (const { at } of this.gates) hud.map.dot(at.x, at.z, '#35b8ff');
    hud.map.arrow(foot.x, foot.z, foot.yaw, '#ffc526');
  }

  protected override render(): void {
    const { stage } = this;
    this.fleet.shadows(stage.renderer, this.front);
    stage.renderer.render(this.scene, stage.camera);
  }

  protected clear(): void {
    this.sound.street(0, 0);
    this.crowd.dispose();
    this.faces.dispose();
    this.cars?.dispose();
    this.walker.dispose();
    this.bubbles.dispose();
    this.arches.dispose();
  }
}
