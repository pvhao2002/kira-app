import type { Game } from '../game';
import { PLACES } from '../sim/places';
import { ahead } from '../sim/tour';
import { h, icon } from '../ui/dom';
import type { Play } from './play';

/** Metres before the end of an open road at which it goes back to its beginning. */
const TURN = 60;

/** Nobody to beat and no clock: a drive to look around, and to take pictures. */
export class StrollPlay implements Play {
  private next = '';

  constructor(private readonly game: Game) {
    const { hud, hooks } = game;
    hud.el.classList.add('stroll');
    hud.el.append(h('button', { type: 'button', class: 'snap', 'aria-label': 'Chụp ảnh', onclick: () => hooks.photograph() }, icon('camera')));
  }

  step(): void {
    const { game } = this;
    const { track, car } = game;
    if (!track.open || car.progress * track.span < track.span - TURN) return;
    game.put(0, 0);
    game.hud.say('Hết đường rồi, về lại đầu đường');
  }

  frame(): void {
    const { game } = this;
    if (!game.often) return;
    const to = ahead(game.setup.map, game.car.s);
    if (to?.name !== this.next && this.next) {
      const at = PLACES[game.setup.map].findIndex(({ name }) => name === this.next);
      game.hud.say(game.hooks.seen(at) ?? this.next, 2400);
    }
    this.next = to?.name ?? '';
    game.hud.brief(to && `${to.name}, ${Math.ceil(to.metres / 10) * 10} m`);
  }
}
