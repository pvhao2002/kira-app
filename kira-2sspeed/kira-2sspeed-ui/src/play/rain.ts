import type { Road } from '../road';
import { Rain } from '../view/rain';
import type { Play } from './play';

/** A shower on top of whatever is played. What it does to the road is in `sim/car.ts`, how it looks in `view/street.ts`. */
export class RainPlay implements Play {
  private readonly rain: Rain;

  constructor(private readonly game: Road, detail: number, night: boolean) {
    this.rain = new Rain([500, 900, 1300][detail], night);
    game.scene.add(this.rain.mesh);
  }

  frame(dt: number): void {
    const { game, rain } = this;
    rain.update(game.seconds, dt, game.camera.position);
    game.sound.rain(dt > 0);
  }

  dispose(): void {
    this.game.sound.rain(false);
    this.rain.dispose();
  }
}
