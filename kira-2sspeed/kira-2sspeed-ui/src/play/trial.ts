import type { Game } from '../game';
import { EV } from '../sim/car';
import type { Slide } from '../sim/score';
import { AHEAD, starsOf, TRIALS, Tryout } from '../sim/trials';
import type { Traffic } from '../sim/traffic';
import { Hoops } from '../view/hoops';
import type { Play } from './play';
import { RushPlay } from './rush';

/** One short trial: it starts somewhere on the street, and ends when it is done or the time is up. */
export class TrialPlay implements Play {
  private readonly tryout: Tryout;
  private readonly hoops: Hoops | null = null;
  private readonly rush: RushPlay | null = null;
  private readonly car: Slide & { progress: number; d: number } = { progress: 0, d: 0, drifting: false, speed: 0, slip: 0, forward: 1 };
  private gate = 0;
  private soup = 1;
  private behind = 0;

  constructor(private readonly game: Game) {
    const { setup, track, scene, hud } = game;
    const trial = TRIALS[setup.trial!];
    this.tryout = new Tryout(trial, track);
    hud.el.classList.add('trial');
    game.put(trial.at, 0);
    game.field.flatMap((c) => c.bot ?? []).forEach((bot, i) => bot.place(trial.at + AHEAD[i], (i - 1) * 3));
    // One to let go of at the right moment.
    if (trial.task === 'camera') game.car.bottles = 1;
    const { gates } = this.tryout;
    if (gates.length || trial.reach) {
      this.hoops = new Hoops(track, gates, trial.reach ? track.start + trial.at + trial.reach : null);
      scene.add(this.hoops.mesh);
    }
    if (trial.task === 'rush') this.rush = new RushPlay(game);
  }

  /** What counts for the stars. */
  get points(): number {
    return this.tryout.value;
  }

  get crowd(): Traffic | undefined {
    return this.rush?.crowd;
  }

  step(dt: number): void {
    const { game, tryout, car: me, rush } = this;
    const { car, track, raceMs, own } = game;
    rush?.step(dt);
    if (raceMs < 0 || tryout.over) return;
    me.progress = car.progress;
    me.d = car.d;
    me.drifting = car.drifting;
    me.speed = car.speed;
    me.slip = car.slip;
    me.forward = Math.cos(car.dir - Math.atan2(track.tx[car.i], track.tz[car.i]));
    tryout.step(dt, me, (car.events & EV.WALL) !== 0, rush ? rush.points : this.passed());
    if (tryout.over && own.racer.out === undefined) own.racer.out = Math.round(raceMs);
  }

  private passed(): number {
    const { field, car } = this.game;
    let n = 0;
    for (const c of field) if (c.bot && c.bot.progress < car.progress) n++;
    return n;
  }

  frame(): void {
    const { game, tryout, rush } = this;
    const { hud, sound, often, ended } = game;
    const { trial: { task, reach, stars }, gates, score } = tryout;
    rush?.frame();
    while (this.gate < gates.length && gates[this.gate].state !== 'ahead') {
      const good = gates[this.gate++].state === 'through';
      sound.play(good ? 'bottle' : 'pop');
      if (!good) hud.say('Trượt cổng!', 700);
      this.hoops!.update();
    }
    if (this.soup - tryout.broth > 0.1) {
      hud.say(`Đổ rồi! Còn ${Math.round(tryout.broth * 100)}%`, 1200);
      this.soup = tryout.broth;
    }
    if (task === 'pass' && tryout.value > this.behind) sound.play('lap');
    this.behind = tryout.value;
    if (!often || ended !== null) return;
    const far = `còn ${Math.max(0, Math.ceil((reach - tryout.metres) / 10) * 10)} m`;
    const time = `${Math.ceil(tryout.left)} giây`;
    if (task === 'drift') hud.score(Math.round(score.total), Math.round(score.chain), score.times, score.left);
    const words = {
      gates: () => `Cổng ${tryout.value}/${gates.length}, còn ${time}`,
      drift: () => `${stars.map((n) => n.toLocaleString('vi-VN')).join(' / ')} điểm, còn ${time}`,
      rush: () => `${stars.map((n) => n.toLocaleString('vi-VN')).join(' / ')} điểm, còn ${time}`,
      pass: () => `Vượt ${tryout.value}/${stars[2]} xe, ${far}`,
      pho: () => `Còn ${Math.round(tryout.broth * 100)}% nước, ${far}, ${time}`,
      camera: () => `Máy đo ${far}`,
      sprint: () => `${far}, ${time}`,
    }[task]();
    hud.brief(words[0].toUpperCase() + words.slice(1), tryout.left < 6);
  }

  verdict(): string {
    const n = starsOf(this.tryout.trial, this.points);
    return n ? `${n} sao!` : 'Chưa được sao nào';
  }

  dispose(): void {
    this.hoops?.dispose();
    this.rush?.dispose();
  }
}
