import type { Game } from '../game';
import { EV } from '../sim/car';
import { HELD_MS, Hunt, ZEAL } from '../sim/hunt';
import type { Play } from './play';

const [RED, BLUE] = ['#ef3e36', '#5aa9ff'];
/** Metres to somebody who catches that make the player look round. */
const NEAR = 35;

/** One catches the others, and whoever is caught helps. */
export class HuntPlay implements Play {
  private readonly rules: Hunt;
  private readonly first: number;
  private readonly bodies;
  private readonly bots;
  private readonly lanes;
  private readonly deaf: () => void;

  constructor(private readonly game: Game) {
    const { field, setup, ownIndex } = game;
    const { net } = setup;
    this.first = net ? field.findIndex((c) => c.entrant.slot === net.it) : Math.floor(Math.random() * field.length);
    this.rules = new Hunt(field.map((c) => c.racer), this.first);
    this.bodies = field.map((c) => c.body);
    this.bots = field.map((c) => c.bot);
    this.lanes = field.map((c) => c.bot ?? c.remote ?? game.car);
    field.forEach((_, n) => this.paint(n));
    const bot = this.bots[this.first];
    if (bot) bot.held = HELD_MS;
    if (this.first === ownIndex) {
      game.car.zeal = ZEAL;
      game.halt = true;
      game.hud.say('Bạn đi bắt! Đợi 3 giây rồi đuổi', 5000);
    } else if (this.first >= 0) {
      game.hud.say(`${field[this.first].entrant.name} đi bắt. Chạy đi!`, 5000);
    }
    this.deaf = net ? net.online.on('caught', (e) => {
      if (e.race === net.race) this.take(this.find(e.slot), this.find(e.by), e.ms);
    }) : () => {};
  }

  private find(slot: number): number {
    return this.game.field.findIndex((c) => c.entrant.slot === slot);
  }

  private paint(n: number): void {
    const hunts = this.rules.hunts(n);
    this.game.colour(n, hunts ? RED : BLUE, hunts ? 0 : 1);
  }

  /** `who` has just been caught: they lose their way for a moment, and are on the other side from then on. */
  private take(who: number, by: number, ms: number): void {
    const { rules } = this;
    // After a lost line the service says it once more.
    if (who < 0 || rules.hunts(who)) return;
    rules.take(who, by, ms);
    this.show(who, by);
  }

  private show(who: number, by: number): void {
    const { game, rules } = this;
    const { field, ownIndex, hud, sound, car } = game;
    rules.count();
    this.paint(who);
    sound.play('lap');
    field[who].bot?.spin();
    if (who === ownIndex) {
      car.spin();
      car.events |= EV.WALL;
      car.zeal = ZEAL;
      hud.say('Bị bắt rồi! Giờ đi bắt người khác', 3000);
    } else if (by === ownIndex) hud.say(`Bắt được ${field[who].entrant.name}!`);
    else hud.say(`${field[who].entrant.name} bị bắt`);
  }

  step(): void {
    const { game } = this;
    if (this.first === game.ownIndex && game.halt && game.raceMs >= HELD_MS) game.halt = false;
  }

  frame(): void {
    const { game, rules, bodies, bots } = this;
    const { raceMs, hud, ownIndex: own, field, track } = game;
    if (!game.online) {
      rules.lead(this.lanes, bots, track.span);
      const who = rules.step(raceMs, bodies);
      if (who >= 0) this.show(who, rules.by);
    }
    rules.count();
    if (!game.online && rules.hunts(own) && rules.running === 0) game.close();
    if (!game.often || game.ended !== null) return;
    const hunting = rules.hunts(own);
    let least = Infinity;
    for (let n = 0; n < field.length; n++) {
      if (n === own || field[n].gone || (hunting ? !rules.runs(n) : !rules.hunts(n))) continue;
      const gap = (bodies[n].progress - bodies[own].progress) * track.span;
      if (Math.abs(gap) < Math.abs(least)) least = gap;
    }
    const far = Number.isFinite(least) ? `${Math.max(1, Math.round(Math.abs(least) / 5)) * 5} m ${least > 0 ? 'phía trước' : 'phía sau'}` : '';
    if (hunting) hud.brief(`Đi bắt! Còn ${rules.running} người${far && `, gần nhất ${far}`}`);
    else hud.brief(`${rules.hunting} người đi bắt${far && `, gần nhất ${far}`}`, Math.abs(least) < NEAR);
  }

  settle(raceMs: number): void {
    const { game, rules, bodies, bots } = this;
    rules.lead(this.lanes, bots, game.track.span);
    const who = rules.step(raceMs, bodies);
    if (who >= 0) bots[who]?.spin();
    rules.count();
    game.race.update(raceMs);
  }

  verdict(): string {
    const { game, rules } = this;
    const { ownIndex: own } = game;
    return rules.hunts(own) ? `Bắt được ${rules.catches[own]} người` : 'Thoát rồi!';
  }

  /** What everybody has caught, for the table at the end. */
  caught(slot: number): { caught: number | null; catches: number } {
    const n = this.find(slot);
    return { caught: this.rules.racers[n].hunting ?? null, catches: this.rules.catches[n] };
  }

  dispose(): void {
    this.deaf();
  }
}
