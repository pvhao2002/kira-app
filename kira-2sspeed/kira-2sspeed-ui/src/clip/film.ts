import type { Entrant, RaceSetup } from '../game';
import { RainPlay } from '../play/rain';
import { Road } from '../road';
import { MAPS } from '../sim/maps';
import type { Traffic } from '../sim/traffic';
import type { Sound } from '../sound';
import { h } from '../ui/dom';
import { Fleet } from '../view/fleet';
import type { Governor } from '../view/quality';
import type { Stage } from '../view/stage';
import { TrafficView } from '../view/traffic';
import type { Clip } from './highlights';
import { Reel } from './reel';
import { Script, type View } from './shots';
import { blank, type Body } from './tape';
import { HIGH, title, WIDE, type Titles } from './title';

export interface FilmSetup extends Pick<RaceSetup, 'map' | 'art' | 'tet' | 'rain'> {
  entrants: readonly Entrant[];
  clip: Clip;
  titles: Titles;
  format: string;
  /** Everybody else who was on the road. */
  crowd?: Traffic;
}

export interface FilmHooks {
  done(film: Blob): void;
  /** The player does not want it after all, or the browser could not make it. */
  quit(failed: boolean): void;
}

/** Nobody wants a mirror full of somebody else's boot. */
const TOO_CLOSE = 2.6;

/** Drives the best moment of a race once more, in front of other cameras, and films it. */
export class Film extends Road {
  readonly hud: { el: HTMLElement; say(text: string, ms?: number): void };
  protected readonly fleet: Fleet;
  private readonly script: Script;
  private readonly bodies: Body[];
  private readonly view: View = { x: 0, y: 0, z: 0, ax: 0, ay: 0, az: 0, fov: 50 };
  private readonly canvas = h('canvas', { width: WIDE, height: HIGH, role: 'img', 'aria-label': 'Clip đang quay' });
  private readonly pen = this.canvas.getContext('2d', { alpha: false })!;
  private readonly bar = h('i');
  private readonly rain: RainPlay | null;
  private readonly traffic: TrafficView | null;
  private reel: Reel | null = null;
  /** Seconds of the clip. */
  private t = 0;
  private over = false;
  private nitro = false;

  constructor(stage: Stage, sound: Sound, private readonly setup: FilmSetup, private readonly hooks: FilmHooks, governor: Governor) {
    super(stage, sound, setup.map, setup.art.street, setup.entrants.length, setup, governor);
    stage.fix([WIDE, HIGH]);
    // Upright they look like rain.
    stage.camera.remove(this.lines.mesh);
    const { clip, art, entrants } = setup;
    const { night } = art.street.pack.head;
    this.script = new Script(clip.tape.from, clip.tape.to, clip.peak);
    this.bodies = entrants.map(blank);
    this.fleet = new Fleet(entrants.map(({ look, name, kind }) => ({ look, name, ghost: kind === 'ghost' })), art.garage, stage.detail, this.street.air, night, stage.spot, this.effects);
    this.scene.add(this.fleet.group);
    this.rain = setup.rain ? new RainPlay(this, stage.detail, night) : null;
    this.traffic = setup.crowd && art.traffic ? new TrafficView(setup.crowd, art.traffic, this.street.air, night, this.fleet.above) : null;
    if (this.traffic) this.scene.add(...this.traffic.meshes);
    this.hud = {
      el: h('main', { class: 'page filming' }, this.canvas,
        h('div', { class: 'sheet' }, h('p', { role: 'status' }, 'Đang quay clip, đợi chút…'), h('div', { class: 'way' }, this.bar),
          h('button', { type: 'button', class: 'btn', onclick: () => this.quit() }, 'Thôi'))),
      say: () => {},
    };
    document.addEventListener('visibilitychange', this.hidden);
  }

  private readonly hidden = (): void => {
    if (this.reel) this.reel.hold = document.hidden;
  };

  quit(failed = false): void {
    if (this.over) return;
    this.over = true;
    this.hooks.quit(failed);
  }

  protected get middle(): Body {
    return this.bodies[this.setup.clip.own];
  }

  get online(): boolean {
    return false;
  }

  face(): void {
    // nobody is driving
  }

  set thumbs(_: boolean) {
    // nothing to press
  }

  override frame(now: number, ms: number): void {
    if (this.over) return;
    // The clip is as long as planned on a slow machine too: that one leaves pictures out.
    if (this.reel) this.t += Math.min(500, ms) / 1000;
    super.frame(now, ms);
    if (this.dropped) return;
    const { pen, stage, script, setup, sound, canvas } = this;
    pen.drawImage(stage.renderer.domElement, 0, 0, WIDE, HIGH);
    title(pen, setup.titles, script, this.t);
    if (!this.reel) {
      try {
        sound.dance(true);
        this.reel = new Reel(canvas, sound.tap(), setup.format);
        this.reel.start();
      } catch (e) {
        console.error(e);
        return this.quit(true);
      }
    }
    if (this.t < script.seconds) return;
    this.over = true;
    const { hooks } = this;
    this.reel.stop().then((film) => {
      if (!this.dropped) hooks.done(film);
    }, () => {
      if (!this.dropped) hooks.quit(true);
    });
  }

  protected step(): void {
    // everything has happened already
  }

  protected draw(dt: number): void {
    const { stage: { camera }, script, bodies, fleet, setup: { clip }, view, track, sound } = this;
    this.seconds += dt;
    const { t } = this;
    const ms = script.race(t);
    for (let n = 0; n < bodies.length; n++) clip.tape.read(n, ms, bodies[n]);
    const own = this.middle;
    script.look(track, own, t, view);
    camera.position.set(view.x, view.y, view.z);
    camera.fov = view.fov;
    camera.lookAt(view.ax, view.ay, view.az);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Smoke and wheels are as slow as the rest.
    const slow = dt * (ms >= clip.tape.to ? 0 : script.isSlow(t) ? script.slowed : 1);
    fleet.begin(slow);
    for (let n = 0; n < bodies.length; n++) {
      const b = bodies[n];
      if (b.gone || (b !== own && this.far(b) < TOO_CLOSE)) fleet.hide(n);
      else fleet.place(n, b, slow, this.spotOf(b), this.far(b));
    }
    fleet.commit();
    this.scenery(slow, own);
    this.traffic?.update(ms, camera);
    this.rain?.frame(slow);
    if (dt > 0) sound.drive(own, true);
    if (own.nitroT > 0 && !this.nitro) sound.play('nitro');
    this.nitro = own.nitroT > 0;
    if (this.frames++ % 4 === 0) this.bar.style.transform = `scaleX(${Math.min(1, t / script.seconds).toFixed(3)})`;
  }

  protected clear(): void {
    this.rain?.dispose();
    this.traffic?.dispose();
  }

  override dispose(): void {
    // The stage and the sound are needed by whatever comes next.
    this.over = true;
    document.removeEventListener('visibilitychange', this.hidden);
    this.reel?.drop();
    this.sound.dance(false);
    this.stage.fix(null);
    super.dispose();
  }
}

/** For the name of the file. */
export const filmName = (map: number, ending: string): string => `kira-2s-speed-${MAPS[map].id}.${ending}`;
