import { Highlights } from './clip/highlights';
import type { Keys } from './input';
import { pack, unpack, type Run } from './net/api';
import { encodeState, readSnapshot, STATE_BYTES, type CarState } from './net/frames';
import { blocked, Horns, loudness } from './sim/horns';
import { Ghost, Recorder } from './net/ghost';
import type { Online, ResultRow, RoomView } from './net/online';
import { RemoteCar } from './net/remote';
import { KINDS, type Look } from './shop/catalog';
import { specOf } from './shop/drivers';
import { Bot } from './sim/bot';
import { Car, EV, noInput, type Pose } from './sim/car';
import { Banter } from './sim/banter';
import { fieldOf } from './sim/form';
import { clamp, rng, smoothstep } from './sim/math';
import { modeOf, type Mode } from './sim/modes';
import { gridSpot, homeward, Race, type Racer } from './sim/race';
import { gapOf, Story } from './sim/story';
import type { StreetArt } from './art/load';
import type { Pack } from './art/unpack';
import { DriftPlay } from './play/drift';
import { HuntPlay } from './play/hunt';
import { ItemsPlay } from './play/items';
import { KnockPlay } from './play/knock';
import type { Play } from './play/play';
import { RainPlay } from './play/rain';
import { RushPlay } from './play/rush';
import { StrollPlay } from './play/stroll';
import { TeamPlay } from './play/team';
import { TetPlay } from './play/tet';
import { TrialPlay } from './play/trial';
import { Road } from './road';
import type { Traffic } from './sim/traffic';
import type { Sound } from './sound';
import { Coach, type Steering } from './ui/coach';
import { Hud } from './ui/hud';
import { ChaseCamera } from './view/chase';
import { Fleet, type Garage } from './view/fleet';
import { STEPS, type Governor } from './view/quality';
import type { Stage } from './view/stage';
import { Bubbles } from './view/bubbles';
import { Tags } from './view/tags';
import { css } from './view/textures';
import { carOf, FRAMES, paintOf } from './view/vehicle';

export interface Entrant {
  slot: number;
  name: string;
  look: Look;
  /** `ghost` repeats the run of `RaceSetup.rival`. */
  kind: 'own' | 'bot' | 'remote' | 'ghost';
  /** One of `TEAMS`. */
  team?: number;
  /** How good this computer driver is, whatever the others are. */
  skill?: number;
}

export interface RaceSetup {
  map: number;
  /** `Infinity` for a drive without an end. */
  laps: number;
  /** In starting order. */
  entrants: Entrant[];
  /** Strength of the computer drivers, as in `SKILLS`; each of them is a little better or worse. */
  skill: number;
  /** Which of them is, for a cup; otherwise it is another one every time. */
  seed?: number;
  mode: Mode;
  /** Which of `TRIALS`, where that is the mode. */
  trial?: number;
  /** Tết decorations and lucky money. */
  tet: boolean;
  rain?: boolean;
  /** Everything there is to see, already loaded. */
  art: { street: StreetArt; garage: Garage; traffic?: Pack<object> };
  /** Set when the server owns the clock and the result. */
  net?: { online: Online; race: number; it: number };
  /** Somebody's earlier run to beat; checked with `usable`. */
  rival?: { run: Run };
  /** The own fastest run so far, to be seen but not in the race; checked with `usable`. */
  past?: Run;
  /** The best moment is wanted for a film. */
  film?: boolean;
  /** Once more on the same street: nobody needs to be shown round. */
  again?: boolean;
  /** For those who are new: what they steer with, so that it can be explained. */
  coach?: Steering;
}

export interface GameHooks {
  /** The order is final. */
  over(rows: ResultRow[], run: Run | null): void;
  pause(): void;
  /** The player wants to take a picture. */
  photograph(): void;
  /** The player has come by this one of `PLACES`; what to tell them about it, if anything. */
  seen(place: number): string | null;
}

export interface Contender {
  racer: Racer;
  entrant: Entrant;
  body: Pose & { progress: number };
  bot: Bot | null;
  remote: RemoteCar | null;
  ghost: Ghost | null;
  color: string;
  /** For bumping into each other a vehicle is two circles: how far from its middle, and how wide. */
  axle: number;
  radius: number;
  gone: boolean;
}

const PLAYS: Partial<Record<Mode, new (game: Game) => Play>> = { knock: KnockPlay, drift: DriftPlay, stroll: StrollPlay, items: ItemsPlay, rush: RushPlay, team: TeamPlay, hunt: HuntPlay, trial: TrialPlay };

/** From the first look at the grid to GO. */
const INTRO_MS = 4200;
const AGAIN_MS = 3100;
/** Solo: how long the car rolls on before the result. */
const ROLL_OUT_MS = 2400;
const SEND_MS = 50;
/** Until then places change without meaning anything. */
const CRUSH_MS = 6000;
/** What is written down after the finish, so a ghost does not vanish on the line. */
const ENCORE_MS = 2500;
/** Metres before the end of a road that has one. */
const LAST_STRETCH = 500;
/** How often during a race the player hears how the own fastest run compares. */
const MARKS = 12;
/** Metres: nearer than this the own fastest run would only be in the way. */
const ASIDE = 5;

/** One race, from building the map to the result. */
export class Game extends Road {
  readonly hud: Hud;
  /** Race time, negative before GO. */
  raceMs = -INTRO_MS;

  protected readonly fleet: Fleet;
  private readonly tags: Tags;
  private readonly bubbles: Bubbles;
  private readonly banter: Banter | null;
  private readonly story: Story | null;
  private readonly chase: ChaseCamera;
  readonly race: Race;
  readonly field: Contender[];
  private readonly bots: Bot[];
  readonly own: Contender;
  readonly ownIndex: number;
  readonly car: Car;
  /** What the car is told to do: the player's keys, or the way home after the finish. */
  readonly controls = noInput();
  private readonly unsubscribe: (() => void)[] = [];
  /** After a crash: nobody drives home. */
  halt = false;
  readonly night: boolean;
  /** What the own driver has done until the finish, for the tasks of the day. */
  readonly tally = { drift: 0, nitros: 0, walls: 0, luck: 0 };
  private readonly coach: Coach | null;
  private readonly plays: Play[] = [];
  /** Looks out for the best moment, where a film can be made of it. */
  readonly highlights: Highlights | null = null;
  private readonly horns: Horns;
  /** Seconds until a computer driver loses patience once more. */
  private patience = 4;
  private readonly recorder = new Recorder();
  /** The own fastest run. It is the last one of the fleet. */
  private readonly past: Ghost | null;
  /** How many of `MARKS` have been passed. */
  private mark = 0;
  private readonly packet = new DataView(new ArrayBuffer(STATE_BYTES));

  /** Server time of GO; null when the race keeps its own time, or while others are still loading. */
  private startAt: number | null = null;
  private now = 0;
  private sentAt = -Infinity;
  private closeAt = 0;
  private lap = 0;
  private rollOut = 0;
  private lost = 0;
  private stuck = 0;
  private bumpT = 0;
  private done = false;
  private closed: number | null = null;

  constructor(
    stage: Stage,
    private readonly keys: Keys,
    sound: Sound,
    readonly setup: RaceSetup,
    readonly hooks: GameHooks,
    governor: Governor,
  ) {
    super(stage, sound, setup.map, setup.art.street, setup.entrants.length + (setup.past ? 1 : 0), setup, governor);
    const { entrants } = setup;
    const { detail, spot, camera } = stage;
    const { night } = setup.art.street.pack.head;
    this.night = night;
    const riders = entrants.map(({ look, name, kind }) => ({ look, name, ghost: kind === 'ghost' }));
    if (setup.past) riders.push({ look: setup.past.look, name: setup.past.name, ghost: true });
    this.fleet = new Fleet(riders, setup.art.garage, detail, this.street.air, night, spot, this.effects);
    this.tags = new Tags(entrants.map((e) => (e.kind === 'own' ? null : e.name)));
    this.bubbles = new Bubbles(entrants.length);
    this.labels.push(this.tags.mesh, this.bubbles.mesh);
    this.scene.add(this.fleet.group, ...this.labels);

    this.past = setup.past ? Ghost.of(this.track, unpack(setup.past.path)) : null;
    const rival = setup.rival ? Ghost.of(this.track, unpack(setup.rival.run.path)) : null;
    const skills = fieldOf(setup.skill, entrants.length, rng(setup.seed ?? Math.floor(Math.random() * 1e9)));
    this.field = entrants.map((entrant, i): Contender => {
      // Beside the ghost, not inside of it.
      const { s, d } = gridSpot(rival && entrant.kind === 'own' && Math.abs(rival.d - gridSpot(i).d) < 2 ? i + 1 : i);
      const ghost = entrant.kind === 'ghost' ? rival : null;
      const bot = entrant.kind === 'bot' ? new Bot(this.track, entrant.skill ?? skills[i], 1 + Math.floor(Math.random() * 1e6), setup.rain) : null;
      const remote = entrant.kind === 'remote' ? new RemoteCar(this.track) : null;
      const placed = new Car(this.track, specOf(entrant.look));
      const { two } = FRAMES[carOf(entrant.look).model];
      if (two) placed.girth = 0.6;
      placed.place(s, d);
      bot?.place(s, d);
      remote?.place(placed.x, placed.y, placed.z, placed.yaw, placed.progress);
      return {
        entrant, bot, remote, ghost,
        body: bot ?? remote ?? ghost ?? placed,
        racer: { slot: entrant.slot, progress: placed.progress, finishMs: null, remote: remote !== null || ghost !== null },
        color: css(paintOf(entrant.look)),
        axle: two ? 0.55 : 1.45, radius: two ? 0.42 : 1,
        gone: false,
      };
    });
    this.bots = this.field.flatMap((c) => c.bot ?? []);
    this.horns = new Horns(this.field.length);
    this.ownIndex = this.field.findIndex((c) => c.entrant.kind === 'own');
    this.own = this.field[this.ownIndex];
    this.car = this.own.body as Car;
    this.car.wet = setup.rain === true;
    this.race = new Race(setup.laps, this.field.map((c) => c.racer));
    this.banter = this.bots.length ? new Banter(this.own.entrant.slot, Math.random) : null;
    this.story = this.field.length > 1 && setup.mode !== 'hunt' ? new Story() : null;
    this.chase = new ChaseCamera(camera, this.calm, carOf(this.own.entrant.look).wheels === 2);
    this.chase.snap(this.car);

    this.coach = setup.coach && setup.mode !== 'items' ? new Coach(setup.coach) : null;
    this.hud = new Hud(
      this.field.map(({ entrant, color }) => ({ slot: entrant.slot, name: entrant.name, color, own: entrant.kind === 'own' })),
      setup.laps, this.track, carOf(this.own.entrant.look).wheels, this.own.entrant.look[KINDS.indexOf('who')], () => hooks.pause(),
    );
    if (setup.again) this.raceMs = -AGAIN_MS;
    // Nothing to wait for: straight off.
    if (setup.laps === Infinity) this.raceMs = 1000;
    const Rules = PLAYS[setup.mode];
    if (Rules) this.plays.push(new Rules(this));
    if (setup.tet) this.plays.push(new TetPlay(this));
    if (setup.rain) this.plays.push(new RainPlay(this, detail, night));
    if (setup.film) {
      const { field } = this;
      this.highlights = new Highlights(this.track, field.map((c) => c.body), this.ownIndex, (n) => field[n].gone, (n) => field[n].entrant.name);
    }
    if (setup.net) this.listen(setup.net.online, setup.net.race);
  }

  /** Race time at which the own race was over, at the finish or before it. */
  get ended(): number | null {
    return this.own.racer.finishMs ?? this.own.racer.out ?? this.closed;
  }

  /** There is nothing left to do for the player. */
  close(): void {
    this.closed ??= Math.round(this.raceMs);
  }

  /** In another colour: on the small map, above the vehicle and in the list. `side`: red is 0, blue 1. */
  colour(n: number, color: string, side: number): void {
    const c = this.field[n];
    c.color = color;
    if (n !== this.ownIndex) this.tags.paint(n, color);
    this.hud.side(c.entrant.slot, side);
  }

  /** A blow the player feels. */
  shake(strength: number): void {
    this.chase.shake(strength);
  }

  /** Somewhere else at once, `s` metres after the start. */
  put(s: number, d: number): void {
    this.car.place(s, d);
    this.chase.snap(this.car);
  }

  protected get middle(): Pose {
    return this.watched.body;
  }

  /** Whom the camera follows: whoever is out while friends race on sees the one in front. */
  get watched(): Contender {
    const { own, field, race } = this;
    const { out } = own.racer;
    if (!this.online || out === undefined || this.raceMs < out + ROLL_OUT_MS) return own;
    for (const r of race.order) for (const c of field) if (c.racer === r && !c.gone && c !== own) return c;
    return own;
  }

  face(n: number): void {
    this.emote(this.own.entrant.slot, n);
  }

  /** Somebody shows a face. */
  emote(slot: number, n: number): void {
    const i = this.field.findIndex((c) => c.entrant.slot === slot);
    if (i < 0) return;
    this.bubbles.say(i, n);
    this.sound.play('pop');
  }

  /** Out of the race. The others vanish in a puff of smoke, the own vehicle rolls to the side. */
  takeOut(slot: number): void {
    const c = this.field.find((f) => f.entrant.slot === slot)!;
    if (c === this.own) return;
    c.gone = true;
    this.hud.say(`${c.entrant.name} bị loại`);
    this.sound.play('lap');
    const { x, y, z, dir, speed } = c.body;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      this.effects.particles.emit(x, y + 0.5, z, Math.sin(dir) * speed * 0.5 + Math.sin(a) * 5, 1 + (i % 3), Math.cos(dir) * speed * 0.5 + Math.cos(a) * 5, 0.9, 1.4, 3, 0xe8edf2);
    }
  }

  private listen(online: Online, race: number): void {
    const current = <T extends { race: number }>(fn: (e: T) => void) => (e: T): void => {
      if (e.race === race) fn(e);
    };
    const visit = (s: Readonly<CarState>): void => {
      for (const c of this.field) if (c.remote && c.entrant.slot === s.slot) c.remote.receive(s, this.now);
    };
    this.unsubscribe.push(
      online.on('go', current((e: { race: number; startAt: number }) => (this.startAt = e.startAt))),
      online.on('cars', (buffer) => {
        if (this.startAt === null) return;
        this.now = online.now() - this.startAt;
        readSnapshot(buffer, visit);
      }),
      online.on('emote', ({ slot, n }) => this.emote(slot, n)),
      online.on('fin', current((e: { race: number; slot: number; ms: number; closeAt: number }) => {
        this.closeAt = e.closeAt;
        const c = this.field.find((f) => f.entrant.slot === e.slot);
        if (!c?.remote) return;
        c.racer.finishMs = e.ms;
        this.hud.say(`${c.entrant.name} đã về đích`);
      })),
      online.on('out', current((e: { race: number; slot: number; ms: number }) => {
        const c = this.field.find((f) => f.entrant.slot === e.slot);
        // After a lost line the service says it once more.
        if (!c || c.racer.out !== undefined || c.racer.finishMs !== null) return;
        c.racer.out = e.ms;
        this.takeOut(e.slot);
      })),
      online.on('room', (room: RoomView) => {
        // Whoever left the race disappears from the road.
        for (const c of this.field) if (c.remote) c.gone = c.racer.out !== undefined || !room.seats.some((s) => s.slot === c.entrant.slot && s.racing);
      }),
      online.on('result', (e) => {
        if (e.race !== race || this.done) return;
        this.done = true;
        this.hooks.over(e.rows, this.run);
      }),
    );
  }

  get online(): boolean {
    return this.setup.net !== undefined;
  }

  /** Until everybody has loaded. */
  protected override get waiting(): boolean {
    return super.waiting || (this.online && this.startAt === null);
  }

  override frame(now: number, ms: number): void {
    if (this.startAt !== null) this.now = this.setup.net!.online.now() - this.startAt;
    super.frame(now, ms);
  }

  // --- simulation, up to 120 times a second and more ------------------------------------------------------------------------

  protected step(dt: number, left: number): void {
    this.raceMs = this.startAt === null ? this.raceMs + dt * 1000 : this.now - left * 1000;
    const { car, own } = this;
    const { ended } = this;
    const finished = ended !== null;
    if (this.halt) Object.assign(this.controls, noInput());
    else if (finished) homeward(car, this.track, this.ownIndex, this.controls);
    else this.obey();
    car.step(dt, this.controls, this.raceMs);
    if (!finished || this.raceMs < ended + ENCORE_MS) this.recorder.note(car, this.raceMs);
    this.bumpT -= dt;
    if (this.raceMs > 0) this.touch();
    own.racer.progress = car.progress;
    if (!finished && own.racer.hunting === undefined && car.progress >= this.setup.laps) this.finish(dt);
    for (const p of this.plays) p.step?.(dt);
  }

  private finish(dt: number): void {
    const { car, setup } = this;
    // Between two steps, where exactly was the line?
    const perStep = Math.max(1e-9, (car.speed * dt) / this.track.span);
    const ms = Math.round(this.raceMs - clamp((car.progress - setup.laps) / perStep, 0, 1) * dt * 1000);
    this.own.racer.finishMs = ms;
    if (!setup.net) return;
    this.send();
    setup.net.online.finish(setup.net.race, ms);
  }

  private obey(): void {
    const { controls: c, keys: { input }, car } = this;
    c.brake = input.brake;
    c.left = input.left;
    c.right = input.right;
    c.drift = input.drift;
    c.nitro = input.nitro;
    c.mini = input.mini;
    c.reset = input.reset;
    c.horn = input.horn;
    // Thumbs are busy steering, so the throttle holds itself, from before the green light on: the start boost is for a key pressed in time.
    c.gas = input.gas || (car.autoMini && !input.brake);
  }

  /** Cars push each other apart. Everyone works this out for their own car only. */
  private touch(): void {
    const { car, own, field, ownIndex, track } = this;
    for (let n = 0; n < field.length; n++) {
      const other = field[n];
      if (n === ownIndex || other.gone || other.ghost) continue;
      const b = other.body;
      if (Math.abs(b.x - car.x) > 5 || Math.abs(b.z - car.z) > 5 || Math.abs(b.y - car.y) > 1.6) continue;
      const touching = own.radius + other.radius;
      for (let k = 0; k < 4; k++) {
        const p = k & 1 ? own.axle : -own.axle;
        const q = k & 2 ? other.axle : -other.axle;
        const dx = car.x + Math.sin(car.yaw) * p - b.x - Math.sin(b.yaw) * q;
        const dz = car.z + Math.cos(car.yaw) * p - b.z - Math.cos(b.yaw) * q;
        const far = Math.hypot(dx, dz);
        if (far >= touching || far < 1e-3) continue;
        const [nx, nz] = [dx / far, dz / far];
        const push = (touching - far) * 0.5;
        const closing = Math.abs((Math.sin(car.dir) * car.speed - Math.sin(b.dir) * b.speed) * nx + (Math.cos(car.dir) * car.speed - Math.cos(b.dir) * b.speed) * nz);
        car.push(nx, nz, push);
        // Metres to the right of the road are what a computer driver understands.
        other.bot?.nudge(-(nx * -track.tz[car.i] + nz * track.tx[car.i]) * push);
        if (closing > 3 && this.bumpT <= 0) {
          this.bumpT = 0.35;
          this.sound.play('land');
          this.chase.shake(clamp(closing / 25, 0.15, 0.6));
          this.effects.particles.sparks((car.x + b.x) / 2, car.y + 0.4, (car.z + b.z) / 2, Math.sin(car.dir) * car.speed * 0.6, Math.cos(car.dir) * car.speed * 0.6, 5);
        }
      }
    }
  }

  // --- once per frame -----------------------------------------------------------------------------------------------------

  protected draw(dt: number): void {
    const { car, field, fleet, tags, bubbles, raceMs, ownIndex, race } = this;
    this.seconds += dt;
    if (dt > 0) {
      Bot.spread(this.bots, dt, raceMs > 0 ? car : undefined);
      for (const c of field) {
        if (c.bot) {
          c.bot.cruise = c.racer.finishMs !== null;
          c.bot.step(dt, raceMs, car.progress);
        } else {
          c.remote?.step(dt, raceMs);
        }
      }
    }
    if (this.setup.rival) this.haunt(this.setup.rival.run.ms);
    fleet.begin(dt);
    bubbles.begin(dt);
    for (let n = 0; n < field.length; n++) {
      const c = field[n];
      c.racer.progress = c.body.progress;
      if (c.gone || (n !== ownIndex && this.blocksView(c.body))) {
        fleet.hide(n);
        tags.hide(n);
        bubbles.place(n, 0, 0, 0, false);
        continue;
      }
      fleet.place(n, c.body, dt, this.spotOf(c.body), this.far(c.body));
      const top = c.body.y + (FRAMES[carOf(c.entrant.look).model].two ? 2.1 : 1.8);
      if (n !== ownIndex) tags.place(n, c.body.x, top, c.body.z);
      bubbles.place(n, c.body.x, top + 0.45, c.body.z);
    }
    if (this.past) this.remember(this.past, dt);
    fleet.commit();
    race.update(raceMs);
    for (const p of this.plays) p.frame(dt);
    if (dt > 0 && raceMs > 0 && (this.ended === null || raceMs < this.ended + ENCORE_MS)) this.highlights?.note(raceMs, dt);
    // Not in the crush at the start.
    const word = raceMs > CRUSH_MS && this.ended === null ? this.banter?.step(dt, race.order) : null;
    if (word) this.emote(word.slot, word.n);

    this.honk(dt);
    this.happen(dt);
    const { ended } = this;
    const home = ended === null ? 0 : smoothstep(0, 2500, raceMs - ended);
    const { watched } = this;
    this.chase.view = this.sight;
    this.chase.behind = this.keys.behind && ended === null && raceMs > 0;
    this.chase.update(dt, watched.body, raceMs < 0 ? smoothstep(-INTRO_MS, -2700, raceMs) : watched === this.own ? 1 - home * 0.55 : 1);
    this.scenery(dt, watched.body);
    if (dt > 0) this.sound.drive(car, this.controls.gas);
    this.show();
    if (this.startAt !== null && raceMs > -500 && raceMs - this.sentAt >= SEND_MS) this.send();
    this.frames++;
  }

  /** Everybody's horn, and who uses it among the computer drivers. */
  private honk(dt: number): void {
    const { field, car, horns, sound, raceMs, track } = this;
    if (dt <= 0) return;
    this.patience -= dt;
    for (let n = 0; n < field.length; n++) {
      const { bot, body, gone, entrant } = field[n];
      if (bot) {
        bot.horn -= dt;
        if (this.patience <= 0 && raceMs > CRUSH_MS && this.ended === null && blocked(bot, car, track.length)) {
          this.patience = 7;
          bot.horn = 0.5;
        }
      }
      if (!gone && horns.step(n, (body.horn ?? 0) > 0, dt)) sound.honk(carOf(entrant.look).model, loudness(Math.hypot(body.x - car.x, body.z - car.z)));
    }
  }

  /** The ghost is where it was at this moment of its own race. */
  private haunt(finishMs: number): void {
    for (const c of this.field) {
      if (!c.ghost) continue;
      c.ghost.step(this.raceMs);
      c.gone = c.ghost.over;
      if (c.racer.finishMs !== null || this.raceMs < finishMs) continue;
      c.racer.finishMs = finishMs;
      if (this.own.racer.finishMs === null) this.hud.say(`${c.entrant.name} đã về đích`);
    }
  }

  /** The own fastest run drives along, unless it is in the way. */
  private remember(past: Ghost, dt: number): void {
    const { car, fleet, field, raceMs, hud, setup } = this;
    past.step(raceMs);
    const n = field.length;
    if (past.over || raceMs < 0 || Math.hypot(past.x - car.x, past.z - car.z) < ASIDE || this.blocksView(past)) fleet.hide(n);
    else fleet.place(n, past, dt, this.spotOf(past), this.far(past));
    const mark = Math.floor((car.progress / setup.laps) * MARKS);
    if (mark <= this.mark || this.ended !== null) return;
    this.mark = mark;
    const lead = past.when(car.progress) - raceMs;
    if (Number.isFinite(lead)) hud.brief(`${lead < 0 ? 'Chậm' : 'Nhanh'} hơn lượt cũ ${(Math.abs(lead) / 1000).toFixed(1).replace('.', ',')} giây`);
  }

  /** Points, for those ways to play that have them. */
  get points(): number | undefined {
    return this.plays.find((p) => p.points !== undefined)?.points;
  }

  /** Everybody else on the road, for those ways to play that have them. */
  get crowd(): Traffic | undefined {
    return this.plays.find((p) => p.crowd)?.crowd;
  }

  /** The own race for others to race against, once it is finished; for some ways to play also when it was over before. */
  get run(): Run | null {
    const { own, recorder, setup, track } = this;
    const ms = own.racer.finishMs ?? (modeOf(setup.mode).early ? own.racer.out : null) ?? null;
    if (ms === null || recorder.full) return null;
    const { name, look } = own.entrant;
    return { map: setup.map, laps: setup.laps, ms, name, look, road: Math.round(track.length * 100), path: pack(recorder.path()), points: this.points };
  }

  /** The own vehicle from the front, square. Moves the camera, so it is for the end of a race. */
  photo(): HTMLCanvasElement {
    const { car, stage, fleet, tags, lines } = this;
    const { camera } = stage;
    const two = FRAMES[carOf(this.own.entrant.look).model].two;
    const [fx, fz, reach] = [Math.sin(car.yaw), Math.cos(car.yaw), two ? 3.1 : 6];
    // From the middle of the road, not from the pavement.
    const side = (car.d > 0 ? -1 : 1) * reach * 0.42;
    camera.position.set(car.x + fx * reach - fz * side, car.y + (two ? 1.35 : 1.3), car.z + fz * reach + fx * side);
    camera.fov = 48;
    // The words cover the lower third.
    camera.lookAt(car.x, car.y + (two ? 0.45 : 0.05), car.z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.field.forEach((c, n) => {
      if (n !== this.ownIndex && this.blocksView(c.body)) fleet.hide(n);
    });
    fleet.commit();
    tags.mesh.visible = lines.mesh.visible = false;
    this.street.update(this.seconds, camera.position, STEPS[stage.step].far);
    this.render();
    tags.mesh.visible = lines.mesh.visible = true;
    const picture = document.createElement('canvas');
    picture.width = picture.height = 1080;
    const from = stage.renderer.domElement;
    const size = Math.min(from.width, from.height);
    picture.getContext('2d')!.drawImage(from, (from.width - size) / 2, (from.height - size) / 2, size, size, 0, 0, 1080, 1080);
    return picture;
  }

  /** A car right in front of the lens would fill the screen. */
  private blocksView(b: Pose): boolean {
    const { position } = this.stage.camera;
    return (b.x - position.x) ** 2 + (b.y + 1 - position.y) ** 2 + (b.z - position.z) ** 2 < 3.6 ** 2;
  }

  private send(): void {
    this.sentAt = this.raceMs;
    encodeState(this.packet, this.car, this.raceMs);
    this.setup.net!.online.sendState(this.packet.buffer as ArrayBuffer);
  }

  /** Sounds, sparks and messages for what the car has just done. */
  private happen(dt: number): void {
    const { car, sound, hud, raceMs, race, setup } = this;
    const e = car.events;
    car.events = 0;
    if (this.ended === null) {
      const { tally, coach } = this;
      if (car.drifting) tally.drift += dt;
      if (e & EV.NITRO) tally.nitros++;
      if (e & EV.WALL) tally.walls++;
      // The light hangs where the words go.
      if (coach && raceMs > 900) {
        coach.step(dt, car, e);
        hud.teach(coach.hint);
      }
    } else {
      hud.teach(null);
    }
    if (e & (EV.MINI | EV.START)) sound.play('mini');
    if (e & EV.START) hud.say('Xuất phát chuẩn!');
    if (e & EV.TWICE) hud.say('Phun đôi!');
    if (e & EV.NITRO) sound.play('nitro');
    if (e & EV.BOTTLE) sound.play('bottle');
    if (e & EV.PAD) sound.play('pad');
    if (e & (EV.WALL | EV.LAND)) {
      sound.play(e & EV.WALL ? 'wall' : 'land');
      this.chase.shake(0.7);
    }
    if (e & EV.WALL) this.scrape(car);

    if (hud.countdown(raceMs >= -3000 && raceMs < 900 ? Math.max(0, Math.ceil(-raceMs / 1000)) : null)) {
      if (raceMs < 0 && raceMs >= -3000) sound.play('tick');
      else if (raceMs >= 0 && raceMs < 500) sound.play('go');
    }

    if (this.ended !== null) {
      if (this.rollOut === 0) {
        const rank = race.rank(this.own.entrant.slot);
        hud.driver.rest(this.story ? (rank === 1 ? 'win' : 'done') : undefined);
        sound.play('finish');
        const { out } = this.own.racer;
        const verdict = this.plays.find((p) => p.verdict)?.verdict?.();
        const words = verdict ?? (out !== undefined ? `Bị loại, hạng ${rank}` : rank === 1 ? 'Về nhất!' : `Về đích thứ ${rank}`);
        hud.say(words, ROLL_OUT_MS);
        this.highlights?.hit(rank === 1 ? 1.5 : 1.1, words);
      }
      this.rollOut += dt * 1000 + 1e-6;
      if (!this.online && this.rollOut > ROLL_OUT_MS && !this.done) {
        this.done = true;
        this.hooks.over(this.soloResult(), this.run);
      }
      return;
    }
    hud.driver.update(dt, car.drifting, (e & EV.PAD) !== 0, car.speed / car.spec.vMax);

    const turn = raceMs > CRUSH_MS ? this.story?.step(dt, race.rank(this.own.entrant.slot)) : null;
    if (turn) hud.driver.call(turn);

    // A road with two ends has no laps: there the last stretch is announced.
    const { open, span } = this.track;
    const lap = open ? Number(car.progress * span > span - LAST_STRETCH) : Math.floor(car.progress);
    if (lap > this.lap && this.own.racer.hunting === undefined) {
      this.lap = lap;
      sound.play('lap');
      if (open) hud.say(`${LAST_STRETCH} m cuối`);
      else if (lap === setup.laps - 1) hud.say('Vòng cuối');
      if (open || lap === setup.laps - 1) hud.driver.call('last');
    }
    const forward = Math.cos(car.dir - Math.atan2(this.track.tx[car.i], this.track.tz[car.i])) * car.speed;
    this.lost = forward < -4 ? this.lost + dt : 0;
    if (this.lost > 1.3) {
      this.lost = 0;
      hud.say('Ngược chiều rồi! Nhấn R để quay lại');
    }
    this.stuck = raceMs > 2500 && this.controls.gas && Math.abs(car.speed) < 2 ? this.stuck + dt : 0;
    if (this.stuck > 1.5) {
      this.stuck = 0;
      hud.say('Kẹt rồi? Nhấn R để về giữa đường');
    }
  }

  private show(): void {
    const { hud, car, race, field, frames, raceMs, setup } = this;
    const { ended } = this;
    const close = this.closeAt > 0 && this.startAt !== null ? this.closeAt - this.startAt - raceMs : 0;
    hud.update(ended ?? raceMs, car.progress, car.speed, car.gauge, car.bottles, ended === null && car.offers, close);
    hud.wheel.set(car.steer);
    if (frames % 6 === 0) hud.standings(race.order, this.own.entrant.slot);
    if (frames % 30 === 0) hud.gap(ended === null && setup.mode !== 'hunt' && raceMs > CRUSH_MS ? gapOf(race.order, this.own.entrant.slot, this.track.span, car.speed) : null);
    if (frames % 3 !== 0) return;
    hud.map.clear();
    for (let n = 0; n < field.length; n++) {
      const c = field[n];
      if (!c.gone && n !== this.ownIndex) hud.map.dot(c.body.x, c.body.z, c.color);
    }
    hud.map.arrow(car.x, car.z, car.yaw, '#ffc526');
  }

  /** The others drive the rest of the distance in no time, so nobody has to wait for the slowest. */
  private soloResult(): ResultRow[] {
    const { laps } = this.setup;
    let ms = this.raceMs;
    for (const c of this.field) if (c.ghost) c.racer.finishMs = this.setup.rival!.run.ms;
    for (let i = 0; i < 60 * 240 && !this.race.over; i++) {
      ms += 1000 / 60;
      for (const c of this.field) {
        if (!c.bot || c.racer.finishMs !== null || c.racer.out !== undefined) continue;
        c.bot.step(1 / 60, ms, c.bot.progress);
        c.racer.progress = c.bot.progress;
      }
      this.race.update(ms);
      for (const p of this.plays) p.settle?.(ms);
    }
    const more = this.plays.find((p) => p.caught);
    return this.race.order.map((r) => ({
      slot: r.slot, name: this.field.find((c) => c.entrant.slot === r.slot)!.entrant.name, ms: r.finishMs, progress: Math.min(laps, r.progress), out: r.out !== undefined, ...more?.caught!(r.slot),
    }));
  }

  /** Touch play: the throttle holds itself, and the mini boost fires by itself. */
  set thumbs(on: boolean) {
    this.car.autoMini = on;
  }

  protected clear(): void {
    for (const p of this.plays) p.dispose?.();
    this.tags.dispose();
    this.bubbles.dispose();
  }

  override dispose(): void {
    // At once, because the line is shared with the next race.
    for (const off of this.unsubscribe.splice(0)) off();
    super.dispose();
  }
}
