import type { Game } from '../game';
import { Knockout } from '../sim/knockout';
import type { Play } from './play';

/** The last one at every mark is out. */
export class KnockPlay implements Play {
  private readonly rules: Knockout;

  constructor(private readonly game: Game) {
    this.rules = new Knockout(game.setup.laps, game.field.length);
  }

  frame(): void {
    const { game, rules } = this;
    const { race, raceMs, hud, own } = game;
    // In a room the service is the referee, and `Game` hears it.
    if (game.online) rules.follow(race.order);
    else {
      const out = rules.update(race.order, raceMs);
      if (out) {
        game.takeOut(out.slot);
        race.update(raceMs);
      }
    }
    if (game.ended !== null) return hud.brief(game.watched === game.own ? null : `Đang xem ${game.watched.entrant.name}`);
    if (!game.often) return;
    const { next, marks, passed } = rules;
    const metres = Math.max(0, ((next ?? game.setup.laps) - own.racer.progress) * game.track.span);
    const last = next !== null && race.rank(own.entrant.slot) === marks.length + 2 - passed;
    const far = `${Math.ceil(metres / 10) * 10} m`;
    hud.brief(next === null ? `Chung kết, còn ${far}` : `${last ? 'Đang cuối! ' : ''}Mốc ${passed + 1}/${marks.length}, ${metres === 0 ? 'đã qua' : `còn ${far}`}`, last);
  }

  settle(raceMs: number): void {
    this.rules.update(this.game.race.order, raceMs);
  }
}
