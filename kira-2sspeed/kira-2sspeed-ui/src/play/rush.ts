import type { Game } from '../game';
import { EV } from '../sim/car';
import { KEEP, Rush } from '../sim/rush';
import { BANK } from '../sim/score';
import { Traffic, type Body } from '../sim/traffic';
import { count } from '../ui/dom';
import { TrafficView } from '../view/traffic';
import type { Play } from './play';

/** What people call them, in the order of `STREAM`. */
const NAMES = ['xe máy', 'xe máy', 'ba gác', 'xe hơi', 'taxi', 'xe 16 chỗ', 'xe tải', 'xe buýt'];
/** Closer than this somebody honks. */
const TIGHT = 0.3;
/** Seconds without a crash for whoever was put back on the road: nobody can help who is there. */
const MERCY = 1.6;

/** Alone among everybody who is on their way home: points for squeezing past, and the first crash is the end. */
export class RushPlay implements Play {
  readonly crowd: Traffic;
  private readonly rush: Rush;
  private readonly view: TrafficView;
  private readonly me;
  private readonly body: Body = { x: 0, y: 0, z: 0, yaw: 0, slope: 0, s: 0, d: 0, speed: 0 };
  private near = false;
  private home = false;
  private mercy = 0;
  private hit: string | null = null;

  constructor(private readonly game: Game) {
    const { setup, track, scene, own, car, air, above, night } = game;
    this.crowd = new Traffic(setup.map, track);
    this.rush = new Rush(this.crowd);
    this.view = new TrafficView(this.crowd, setup.art.traffic!, air, night, above);
    scene.add(...this.view.meshes);
    this.me = { x: 0, y: 0, z: 0, yaw: 0, dir: 0, speed: 0, s: 0, axle: own.axle, radius: car.girth < 1 ? 0.36 : 0.9 };
  }

  get points(): number {
    return this.rush.total;
  }

  step(dt: number): void {
    const { game: { car, controls, raceMs, own, ended }, rush, me } = this;
    if (raceMs < 0) return;
    if (own.racer.finishMs !== null && !this.home) {
      this.home = true;
      rush.home();
    }
    if (car.events & EV.WALL) rush.wall();
    if (controls.reset) this.mercy = MERCY;
    if ((this.mercy -= dt) > 0) return;
    me.x = car.x;
    me.y = car.y;
    me.z = car.z;
    me.yaw = car.yaw;
    me.dir = car.dir;
    me.speed = car.speed;
    me.s = car.s;
    if (ended !== null) {
      // Nobody falls any more, and nobody goes through anybody.
      if (rush.beside(raceMs, me)) this.push(0.25);
      return;
    }
    const what = rush.step(dt, raceMs, me);
    if (what === 'near') this.near = true;
    else if (what === 'crash') this.crash();
  }

  /** Away from the one it was. */
  private push(much: number): Body {
    const { game: { car, raceMs }, crowd, rush, body } = this;
    crowd.at(rush.who, raceMs, body);
    const [dx, dz] = [car.x - body.x, car.z - body.z];
    const far = Math.hypot(dx, dz) || 1;
    car.push(dx / far, dz / far, much);
    return body;
  }

  private crash(): void {
    const { game, crowd, rush } = this;
    const { car, own, raceMs, sound, effects: { particles } } = game;
    this.hit = NAMES[crowd.kind[rush.who]];
    own.racer.out = Math.round(raceMs);
    crowd.stop = raceMs;
    const { x, y, z } = this.push(0.3);
    const [mx, mz] = [(x + car.x) / 2, (z + car.z) / 2];
    car.speed *= 0.2;
    car.spin();
    game.halt = true;
    game.shake(1);
    sound.play('bonk');
    sound.play('wall');
    particles.sparks(mx, y + 0.8, mz, Math.sin(car.dir) * 8, Math.cos(car.dir) * 8, 22);
    for (let k = 0; k < 12; k++) particles.emit(mx, y + 0.6, mz, Math.sin(k) * 4, 1.5, Math.cos(k) * 4, 0.9, 1.1, 2.6, 0xd8d2c6);
  }

  frame(): void {
    const { game: { hud, sound, often, raceMs, highlights, camera }, rush, crowd } = this;
    if (this.near) {
      this.near = false;
      const { gap, times } = rush;
      const who = NAMES[crowd.kind[rush.who]];
      const words = gap < 0.05 ? `Sượt qua ${who}!` : `Lách ${who}, còn ${Math.round(gap * 100)} cm`;
      sound.play(gap < TIGHT ? 'horn' : 'pop');
      if (gap < TIGHT || times > 2) hud.say(words);
      highlights?.hit(0.45 + 0.15 * times, words);
    }
    if (often) hud.score(rush.total, rush.left > 0 ? rush.gained : 0, rush.times, (rush.left / KEEP) * BANK);
    this.view.update(raceMs, camera);
  }

  verdict(): string {
    const { hit, points } = this;
    return hit ? `Tông ${hit} rồi! ${count(points)} điểm` : `Về tới nhà! ${count(points)} điểm`;
  }

  dispose(): void {
    this.view.dispose();
  }
}
