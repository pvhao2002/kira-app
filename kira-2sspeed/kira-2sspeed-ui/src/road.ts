import type { Mesh, Object3D, PerspectiveCamera, Scene } from 'three';
import type { StreetArt } from './art/load';
import type { Mode } from './input';
import { Loop } from './loop';
import type { Car, Pose } from './sim/car';
import { MAPS, trackOf } from './sim/maps';
import { sample, type Track } from './sim/track';
import type { Sound } from './sound';
import type { Hud } from './ui/hud';
import type { Air } from './view/air';
import { Effects, SpeedLines } from './view/effects';
import type { Fleet, Spot } from './view/fleet';
import { Orbit } from './view/orbit';
import { STEPS, type Governor } from './view/quality';
import { calm, type Stage } from './view/stage';
import { buildStreet, type Afoot, type Street } from './view/street';

/** A street with vehicles on it, drawn frame by frame: what a race and a ride have in common. */
export abstract class Road {
  readonly track: Track;
  readonly scene: Scene;
  readonly effects: Effects;
  /** Time for everything that moves by itself. */
  seconds = 0;
  protected readonly street: Street;
  protected readonly lines = new SpeedLines();
  protected readonly calm = calm();
  protected frames = 0;
  protected paused = false;
  protected dropped = false;
  /** Names and signs in the air, which have no place in a photo. */
  protected readonly labels: Object3D[] = [];
  /** Set while the player takes a picture. */
  private orbit: Orbit | null = null;
  private readonly loop = new Loop((dt, left) => this.step(dt, left), (dt) => this.draw(dt));
  private readonly spot: Spot = { s: 0, d: 0, tx: 0, tz: 1, wall: 20 };
  private warming = false;

  /** From where the driver sees the road, one of `VIEWS`. */
  sight = 0;

  /** Whose keys count. */
  readonly mode: Mode = 'race';
  abstract readonly hud: Pick<Hud, 'el' | 'say'>;
  protected abstract readonly fleet: Fleet;
  /** What the picture is about: its shadow has to be in it. */
  protected abstract readonly middle: Pose;

  /** `place`: the street, one of `MAPS`. `vehicles`: how many leave tracks. */
  protected constructor(protected readonly stage: Stage, readonly sound: Sound, readonly place: number, art: StreetArt, vehicles: number, weather: { tet: boolean; rain?: boolean; afoot?: Afoot }, private governor: Governor) {
    const { detail } = stage;
    this.track = trackOf(place);
    const { light } = art.pack.head;
    this.street = buildStreet(art, MAPS[place], this.track, detail, stage.sharp, stage.smooth, weather);
    this.scene = stage.scene({ color: light.fog, far: 1.6 / light.fogK });
    this.effects = new Effects(vehicles, detail, stage, weather.rain);
    this.scene.add(this.street.group, this.effects.group);
    stage.camera.add(this.lines.mesh);
  }

  /** Up to 120 times a second and more. */
  protected abstract step(dt: number, left: number): void;
  /** Once per frame. */
  protected abstract draw(dt: number): void;
  /** The player shows a face. */
  abstract face(n: number): void;
  /** Played with thumbs. */
  abstract set thumbs(on: boolean);
  /** Other people are waiting on the other end: it goes on whatever this player does. */
  abstract get online(): boolean;

  get camera(): PerspectiveCamera {
    return this.stage.camera;
  }

  /** Where shadows on the road are drawn, seen from above. */
  get above(): Scene {
    return this.fleet.above;
  }

  get air(): Air {
    return this.street.air;
  }

  /** Height of the picture on the screen. */
  get pixels(): number {
    return this.stage.pixels;
  }

  /** True in every sixth picture: often enough for numbers that are read. */
  get often(): boolean {
    return this.frames % 6 === 0;
  }

  /** Compiles every shader and uploads every buffer now, so nothing stalls in the middle of a bend. */
  async warmUp(): Promise<void> {
    const { stage, scene, lines } = this;
    this.draw(0);
    this.warming = true;
    await stage.renderer.compileAsync(scene, stage.camera);
    this.warming = false;
    if (this.dropped) return this.dispose();
    const culled: Object3D[] = [];
    scene.traverse((o) => {
      if (!(o as Partial<Mesh>).geometry || !o.frustumCulled) return;
      o.frustumCulled = false;
      culled.push(o);
    });
    lines.mesh.visible = true;
    this.render();
    for (const o of culled) o.frustumCulled = true;
    this.rest();
  }

  /** The next frame starts counting afresh. */
  private rest(): void {
    this.loop.reset();
    this.governor.pause();
  }

  /** The player has changed the graphics setting. */
  watch(governor: Governor): void {
    this.governor = governor;
  }

  /** Alone only: nobody else's clock waits. */
  set pause(on: boolean) {
    this.paused = on && !this.online;
    this.rest();
    if (this.paused) this.sound.drive(null, false);
  }

  /** Nothing moves while this is true. */
  protected get waiting(): boolean {
    return this.paused;
  }

  frame(now: number, ms: number): void {
    if (this.waiting) {
      this.loop.reset();
      this.draw(0);
      this.frameUp();
    } else {
      this.loop.frame(now);
      const step = this.governor.frame(ms);
      if (step !== null) this.stage.setStep(step);
    }
    // That was the end of it, and the street is gone: drawing it now would load it all again, for good.
    if (this.dropped) return;
    this.render();
  }

  /** Lets the player walk round with a camera while everything stands still. */
  pose(): Orbit {
    const { middle: { x, y, z, yaw }, track, street, scene, labels, stage, lines } = this;
    scene.remove(...labels);
    stage.camera.remove(lines.mesh);
    const at = this.middle as Pose & { i?: number; s?: number };
    return (this.orbit = new Orbit(track, (i) => street.wall(i), { x, y, z, yaw, i: at.i ?? sample(track, Math.floor((at.s ?? 0) / track.ds)) }));
  }

  unpose(): void {
    if (!this.orbit) return;
    this.orbit = null;
    this.scene.add(...this.labels);
    this.stage.camera.add(this.lines.mesh);
  }

  private frameUp(): void {
    const { orbit, stage } = this;
    if (!orbit) return;
    orbit.apply(stage.camera);
    this.street.update(this.seconds, stage.camera.position, STEPS[stage.step].far);
  }

  /** What the camera sees, no wider than 1920 pixels. */
  take(): HTMLCanvasElement {
    this.draw(0);
    this.frameUp();
    this.render();
    const from = this.stage.renderer.domElement;
    const scale = Math.min(1, 1920 / from.width);
    const picture = document.createElement('canvas');
    picture.width = Math.round(from.width * scale);
    picture.height = Math.round(from.height * scale);
    picture.getContext('2d')!.drawImage(from, 0, 0, picture.width, picture.height);
    return picture;
  }

  protected render(): void {
    const { stage } = this;
    this.fleet.shadows(stage.renderer, this.middle);
    stage.renderer.render(this.scene, stage.camera);
  }

  /** Dust, lines of speed and the street itself, once the camera is where it belongs. */
  protected scenery(dt: number, body: Pose): void {
    const { stage } = this;
    this.effects.update(dt, stage.pixels, stage.camera.fov);
    this.lines.update(dt, this.calm ? 0 : body.nitroT > 0 ? 1 : body.boostT > 0 ? 0.55 : 0);
    this.street.update(this.seconds, stage.camera.position, STEPS[stage.step].far);
  }

  /** What a vehicle has around it, for the reflections on its paint. */
  protected spotOf(b: Pose): Spot {
    const { track, spot, street } = this;
    // Everyone but remote cars knows where on the lap it is.
    const at = b as Pose & { s?: number; d?: number; i?: number };
    const s = at.s ?? 0;
    const i = at.i ?? sample(track, Math.floor(s / track.ds));
    spot.s = s;
    spot.d = at.d ?? 0;
    spot.tx = track.tx[i];
    spot.tz = track.tz[i];
    spot.wall = street.wall(i);
    return spot;
  }

  /** From the eye to a vehicle. */
  protected far(b: Pose): number {
    const { position: eye } = this.stage.camera;
    return Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z);
  }

  /** Along the wall. */
  protected scrape(car: Car): void {
    const { tx, tz } = this.track;
    const side = Math.sign(car.d) * 0.95;
    const [vx, vz] = [Math.sin(car.dir) * car.speed * 0.5, Math.cos(car.dir) * car.speed * 0.5];
    this.effects.particles.sparks(car.x - tz[car.i] * side, car.y + 0.3, car.z + tx[car.i] * side, vx, vz, 12);
  }

  /** What else has to go. */
  protected abstract clear(): void;

  dispose(): void {
    // At once, because the camera and the line are shared with whatever comes next.
    this.stage.camera.remove(this.lines.mesh);
    this.sound.drive(null, false);
    this.hud.el.remove();
    // three.js trips over materials that vanish while it waits for their shaders; warmUp() comes back here.
    this.dropped = true;
    if (this.warming) return;
    this.lines.mesh.geometry.dispose();
    this.lines.mesh.material.dispose();
    this.clear();
    this.effects.dispose();
    this.fleet.dispose();
    this.street.dispose();
  }
}
