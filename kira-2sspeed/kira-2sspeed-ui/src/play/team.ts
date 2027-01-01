import type { Game } from '../game';
import { teamScore, TEAMS } from '../sim/teams';
import type { Play } from './play';

/** Two teams, and the places of everybody count. */
export class TeamPlay implements Play {
  constructor(private readonly game: Game) {
    game.field.forEach((c, n) => game.colour(n, TEAMS[c.entrant.team ?? 0].color, c.entrant.team ?? 0));
  }

  /** What it would come to if everybody were at the finish now. */
  private get score(): [number, number] {
    const { race, field } = this.game;
    return teamScore(race.order.map((r) => ({ slot: r.slot, ms: 0 })), (slot) => field.find((c) => c.entrant.slot === slot)?.entrant.team ?? 0);
  }

  frame(): void {
    const { game } = this;
    if (!game.often) return;
    const [red, blue] = this.score;
    game.hud.brief(`${TEAMS[0].name} ${red} – ${blue} ${TEAMS[1].name}`);
  }
}
