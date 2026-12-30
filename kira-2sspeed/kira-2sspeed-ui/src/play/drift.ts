import type { Game } from '../game';
import { EV } from '../sim/car';
import { Score, type Slide } from '../sim/score';
import { count } from '../ui/dom';
import type { Play } from './play';

/** Points this chain has to be worth for a word about it. */
const WORTH = 300;

/** Alone on the road, for drift points. */
export class DriftPlay implements Play {
  private readonly score = new Score();
  private readonly slide: Slide = { drifting: false, speed: 0, slip: 0, forward: 1 };
  private banked = 0;
  private lost = 0;

  constructor(private readonly game: Game) {}

  get points(): number {
    return Math.round(this.score.total);
  }

  step(dt: number): void {
    const { game: { car, track, raceMs, ended }, score, slide } = this;
    if (raceMs < 0) return;
    if (ended !== null) {
      this.banked += score.finish();
      return;
    }
    if (car.events & EV.WALL) this.lost += score.hit();
    slide.drifting = car.drifting;
    slide.speed = car.speed;
    slide.slip = car.slip;
    slide.forward = Math.cos(car.dir - Math.atan2(track.tx[car.i], track.tz[car.i]));
    this.banked += score.step(dt, slide);
  }

  frame(): void {
    const { game: { hud, sound, often, ended }, score } = this;
    if (this.lost >= WORTH) hud.say(`Đụng rồi! Mất ${count(Math.round(this.lost))} điểm`);
    if (this.banked >= WORTH && ended === null) {
      hud.say(`+${count(Math.round(this.banked))}`);
      sound.play('bottle');
    }
    this.lost = this.banked = 0;
    if (often) hud.score(this.points, Math.round(score.chain), score.times, score.left);
  }

  verdict(): string {
    return `${count(this.points)} điểm!`;
  }
}
