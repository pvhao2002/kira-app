import { BoxGeometry, MeshBasicMaterial } from 'three';
import type { Game } from '../game';
import { MAPS } from '../sim/maps';
import { Pickups, rows } from '../sim/pickups';
import { Flurry } from '../view/flurry';
import { Goods } from '../view/goods';
import { wish } from '../view/tet';
import { canvasTexture, FONT } from '../view/textures';
import type { Play } from './play';

/** Coins in one red envelope, and how many of them one gets in a race. */
export const [LUCK, MOST] = [10, 20];

/** Tết on top of whatever is played: petals, a wish over the road, and lucky money to drive over. */
export class TetPlay implements Play {
  private readonly money: Pickups;
  private readonly goods: Goods;
  private readonly flurry: Flurry;
  private readonly banner: ReturnType<typeof wish>;

  constructor(private readonly game: Game) {
    const { track, setup, scene } = game;
    this.money = new Pickups(track, rows(track, track.open ? 420 : 210, 3, 2.3, setup.map + 1), 12_000);
    const paper = canvasTexture(128, 192, (g) => {
      g.fillStyle = '#e0231b';
      g.fillRect(0, 0, 128, 192);
      g.strokeStyle = '#ffd34a';
      g.lineWidth = 5;
      g.strokeRect(8, 8, 112, 176);
      g.beginPath();
      g.arc(64, 96, 38, 0, 7);
      g.fillStyle = '#ffd34a';
      g.fill();
      g.fillStyle = '#c4160f';
      g.font = `800 42px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('LỘC', 64, 99);
    });
    this.goods = new Goods(this.money, new BoxGeometry(0.66, 1, 0.06), new MeshBasicMaterial({ map: paper }));
    const { city, id } = MAPS[setup.map];
    this.flurry = new Flurry(170, city === 'hn' || id === 'ha-giang' ? [0xffa9c4, 0xff7fa8] : [0xffd21f, 0xffe06a], setup.art.street.pack.head.night);
    this.banner = wish(track);
    scene.add(this.goods.mesh, this.flurry.mesh, this.banner);
  }

  step(): void {
    const { game, money } = this;
    const { car, raceMs, tally } = game;
    if (raceMs < 0 || game.ended !== null || tally.luck >= MOST || money.take(car.x, car.y, car.z, raceMs) < 0) return;
    tally.luck++;
    game.sound.play('coin');
    game.hud.say(tally.luck === MOST ? `Đủ ${MOST} lì xì rồi` : `Lì xì +${LUCK} xu`, 700);
  }

  frame(): void {
    const { game, goods, flurry } = this;
    const { position, fov } = game.camera;
    // Whoever has enough leaves the road empty.
    goods.update(game.seconds, game.tally.luck < MOST ? game.raceMs : -Infinity, position);
    flurry.update(game.seconds, game.pixels / (2 * Math.tan((fov * Math.PI) / 360)));
  }

  dispose(): void {
    this.goods.dispose();
    this.flurry.dispose();
    this.banner.geometry.dispose();
    this.banner.material.map?.dispose();
    this.banner.material.dispose();
  }
}
