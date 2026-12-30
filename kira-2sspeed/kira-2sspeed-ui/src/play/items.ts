import type { Contender, Game } from '../game';
import { CHUOI, COI, DEP, KHOI, roll, Skirmish } from '../sim/items';
import { Pickups, rows } from '../sim/pickups';
import { Goods } from '../view/goods';
import { box, Missiles } from '../view/missiles';
import { FRAMES, carOf } from '../view/vehicle';
import type { Play } from './play';

/** Metres between two rows of boxes. */
const [EVERY, OPEN] = [210, 330];
const BACK_MS = 3500;
/** How far away a computer driver throws, and how near somebody has to be for its horn. */
const [THROW, HONK] = [130, 13];
/** Seconds behind smoke. */
const SMOKE = 3;

/** Boxes on the road with something in them for the others. Everyone judges only the vehicles they drive themselves. */
export class ItemsPlay implements Play {
  private readonly boxes: Pickups;
  private readonly goods: Goods;
  private readonly things: Skirmish;
  private readonly view: Missiles;
  /** What everybody has, as a place in `ITEMS`, or -1. */
  private readonly held: Int8Array;
  /** Computer drivers: seconds until they use it. Everyone: seconds behind smoke. */
  private readonly wait: Float32Array;
  private readonly smoke: Float32Array;
  private pressed = false;
  /** Whom the player has thrown at. */
  private aimed = -1;
  private readonly deaf: () => void;

  constructor(private readonly game: Game) {
    const { track, setup, scene, field, car, hud } = game;
    car.tank = false;
    this.boxes = new Pickups(track, rows(track, track.open ? OPEN : EVERY, 4, 2.7, setup.map + 31), BACK_MS, 2);
    const { geometry, material } = box();
    this.goods = new Goods(this.boxes, geometry, material);
    this.things = new Skirmish(track, field.map((c) => ({
      body: c.body,
      get gone() {
        return c.gone || c.racer.finishMs !== null || c.racer.out !== undefined;
      },
    })), (what, i, nx, nz) => this.happen(what, i, nx, nz));
    this.view = new Missiles(this.things, field.length);
    this.held = new Int8Array(field.length).fill(-1);
    this.wait = new Float32Array(field.length);
    this.smoke = new Float32Array(field.length);
    scene.add(this.goods.mesh, ...this.view.meshes);
    hud.item(-1);
    const { net } = setup;
    this.deaf = net ? net.online.on('use', (e) => {
      const i = field.findIndex((c) => c.entrant.slot === e.slot);
      if (e.race === net.race && i >= 0) this.things.use(i, e.item, field.findIndex((c) => c.entrant.slot === e.to), e.s, e.d, game.raceMs);
    }) : () => {};
  }

  step(): void {
    const { game, held } = this;
    const { car, raceMs, ownIndex: own } = game;
    const press = game.controls.nitro && !this.pressed;
    this.pressed = game.controls.nitro;
    if (raceMs < 0 || game.ended !== null) return;
    this.open(own, raceMs);
    if (!press || held[own] < 0 || car.spinT > 0) return;
    const item = held[own];
    const to = item === DEP || item === KHOI ? this.before(own) : -1;
    this.aimed = item === DEP ? to : -1;
    if (item === DEP || item === CHUOI) game.sound.play('throw');
    this.use(own, item, to);
    const { net } = game.setup;
    net?.online.use(net.race, item, to < 0 ? -1 : game.field[to].entrant.slot, car.s, car.d);
    game.hud.item(-1);
  }

  /** Whoever drives through a box has it, if their hands are free. */
  private open(i: number, ms: number): void {
    const { game, held, boxes, wait } = this;
    const c = game.field[i];
    const { x, y, z } = c.body;
    if (held[i] >= 0 || boxes.take(x, y, z, ms) < 0 || c.remote) return;
    held[i] = roll(game.race.rank(c.entrant.slot), game.field.length, Math.random);
    wait[i] = 1.2 + Math.random() * 4;
    if (i !== game.ownIndex) return;
    game.sound.play('bottle');
    game.hud.item(held[i]);
  }

  private use(i: number, item: number, to: number): void {
    const { game, held, things } = this;
    const { s, d } = game.field[i].body as { s?: number; d?: number };
    held[i] = -1;
    things.use(i, item, to, s ?? 0, d ?? 0, game.raceMs);
  }

  /** The next one in front who is still racing, or -1. */
  private before(i: number): number {
    const { race: { order }, field } = this.game;
    const { slot } = field[i].entrant;
    let found = -1;
    for (const r of order) {
      if (r.slot === slot) return found;
      if (r.finishMs !== null || r.out !== undefined) continue;
      found = field.findIndex((c) => c.entrant.slot === r.slot);
      if (field[found].gone) found = -1;
    }
    return -1;
  }

  /** Metres from one to another along the road. */
  private gap(from: Contender, to: Contender): number {
    return (to.body.progress - from.body.progress) * this.game.track.span;
  }

  /** What computer drivers do with it. */
  private think(i: number, dt: number): void {
    const { game: { field }, held, wait } = this;
    const c = field[i];
    if ((wait[i] -= dt) > 0 || c.bot!.spinT > 0) return;
    const item = held[i];
    let to = -1;
    if (item === DEP || item === KHOI) {
      to = this.before(i);
      if (to < 0 || this.gap(c, field[to]) > THROW) return;
    } else if (item === COI && !field.some((o) => o !== c && !o.gone && Math.abs(this.gap(c, o)) < HONK)) {
      return;
    }
    this.use(i, item, to);
  }

  private happen(what: 'hit' | 'saved' | 'drink' | 'smoke' | 'honk' | 'shove', i: number, nx: number, nz: number): void {
    const { game, smoke } = this;
    const { field, sound, hud, car, effects: { particles } } = game;
    const { body, bot, entrant } = field[i];
    const own = i === game.ownIndex;
    const near = own || Math.hypot(body.x - car.x, body.z - car.z) < 60;
    if (what === 'drink') return own ? car.drink() : bot?.drink();
    if (what === 'hit') {
      if (own) {
        car.spin();
        hud.say('Dính đòn rồi!');
        game.shake(0.8);
      } else {
        bot?.spin();
        if (this.aimed === i) hud.say(`Trúng ${entrant.name} rồi!`);
      }
      if (near) sound.play('bonk');
      particles.sparks(body.x, body.y + 0.8, body.z, Math.sin(body.dir) * body.speed * 0.5, Math.cos(body.dir) * body.speed * 0.5, 10);
    } else if (what === 'saved') {
      if (own) hud.say('Nón lá đỡ giùm rồi!');
      if (near) sound.play('pop');
      for (let k = 0; k < 8; k++) particles.emit(body.x, body.y + 2, body.z, Math.sin(k) * 4, 3, Math.cos(k) * 4, 0.7, 0.5, 0.2, 0xf3dfae);
    } else if (what === 'smoke') {
      smoke[i] = SMOKE;
      if (bot) bot.dazed = SMOKE;
      if (!own) return;
      hud.smoke();
      hud.say('Khói quá trời!');
    } else if (what === 'honk') {
      if (near) sound.play('horn');
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        particles.emit(body.x, body.y + 0.7, body.z, Math.sin(a) * 26, 0.4, Math.cos(a) * 26, 0.5, 0.7, 3, 0xffffff);
      }
    } else if (own) {
      car.shove(nx, nz);
      game.shake(0.6);
      hud.say('Bị kèn hơi đẩy!');
    } else {
      bot?.shove(nx, nz);
    }
  }

  frame(dt: number): void {
    const { game, things, view, held, smoke } = this;
    const { field, ownIndex: own, raceMs, seconds, hud, effects: { particles } } = game;
    view.begin();
    for (let i = 0; i < field.length; i++) {
      const c = field[i];
      if (dt > 0 && i !== own && raceMs > 0 && !c.gone && c.racer.finishMs === null) {
        if (held[i] < 0) this.open(i, raceMs);
        else if (c.bot) this.think(i, dt);
      }
      const { x, y, z } = c.body;
      if (smoke[i] > 0) {
        smoke[i] -= dt;
        if (dt > 0 && i !== own) particles.emit(x, y + 1.3, z, Math.sin(i + seconds * 9), 1.6, Math.cos(i + seconds * 7), 0.8, 1.1, 2.2, 0x9aa3af);
      }
      if (c.gone || !things.covered(i, raceMs)) continue;
      const { two } = FRAMES[carOf(c.entrant.look).model];
      view.hat(x, y + (two ? 1.82 : 1.75), z, two ? 0.5 : 1, seconds + i);
    }
    if (dt > 0) things.step(dt, raceMs);
    this.goods.update(seconds, raceMs, game.camera.position);
    view.update(seconds);
    if (game.often) hud.brief(game.ended === null && things.sandals.some((s) => s.on && s.to === own) ? 'Dép lào đang bay tới!' : null, true);
  }

  dispose(): void {
    this.deaf();
    this.goods.dispose();
    this.view.dispose();
  }
}
