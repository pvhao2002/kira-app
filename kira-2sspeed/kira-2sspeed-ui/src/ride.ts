import { Quaternion, Vector3 } from 'three';
import type { PeopleArt, StreetArt, Who } from './art/load';
import type { Keys } from './input';
import { RemoteCar } from './net/remote';
import { FASTER, SLOWER, type Hears, type RideLine } from './net/rides';
import { stranger } from './party';
import { Road } from './road';
import { KINDS } from './shop/catalog';
import { specOf } from './shop/drivers';
import { Bot } from './sim/bot';
import { Car, EV, noInput, type Pose } from './sim/car';
import { errandFee, goalOf, someErrand, type Errand } from './sim/errands';
import { deadline, price, starsFor, starsForMeal, tipFor } from './sim/fares';
import { Horns } from './sim/horns';
import { passes, roadGates, type RoadGate } from './sim/gates';
import { MAPS } from './sim/maps';
import { clamp, damp, lerp, smoothstep } from './sim/math';
import { distance, PLACES } from './sim/places';
import { ahead, LONG, PHASES, stopAt, Trip, type Since, type Stop } from './sim/trip';
import type { Sound } from './sound';
import { Board, km, type Offer } from './ui/board';
import { Hud } from './ui/hud';
import { Bubbles } from './view/bubbles';
import { ChaseCamera } from './view/chase';
import { Fleet, type Garage, type Rider } from './view/fleet';
import { GatesView } from './view/gates';
import { Marker } from './view/marker';
import type { Governor } from './view/quality';
import type { Stage } from './view/stage';
import { css } from './view/textures';
import { carOf, FRAMES, paintOf } from './view/vehicle';
import { Walker } from './view/walker';

export interface RideSetup {
  map: number;
  me: Rider;
  /** What a passenger has ordered; without it the player drives. */
  order?: Order;
  /** A driver takes every passenger who calls. */
  take: boolean;
  /** What a driver is called for. */
  jobs: 'all' | 'ride' | 'meal';
  /** A driver comes from another street. */
  come?: Arrival;
  tet: boolean;
  /** To real passengers and drivers. */
  line(hears: Hears): RideLine;
  art: { street: StreetArt; garage: Garage; people: (who: Who) => Promise<PeopleArt> };
}

export interface Order {
  from: number;
  to: number;
  wheels: 2 | 4;
}

/** What a driver has to do, over one street or several. */
interface Job {
  errand: Errand;
  guest: Rider;
  fare: number;
  /** To be delivered; otherwise somebody comes along. */
  meal: string | null;
  /** On which part of the way this is, and what has happened before. */
  leg: number;
  since?: Since;
}

/** Through a gate, at full speed. */
export interface Arrival {
  /** The place of its gate on this street. */
  gate: number;
  /** Metres beside the middle of the road, and m/s. */
  d: number;
  speed: number;
  wait: number;
  job: Job | null;
}

/** What a ride came to. */
export interface Bill {
  driver: Rider;
  from: number;
  to: number;
  metres: number;
  fare: number;
  /** Driven by another player, who waits for stars. */
  real: boolean;
}

export interface RideHooks {
  /** The driver has changed their mind about `take`. */
  taking(all: boolean): void;
  /** The driver has been paid, or got something on top of it. */
  earned(coins: number, what: 'ride' | 'meal' | 'tip'): void;
  /** The passenger has got off. */
  arrived(bill: Bill): void;
  /** The passenger does not want to any more. */
  cancelled(): void;
  pause(): void;
  /** The driver comes close to the gate to this street. */
  nearing(map: number): void;
  /** Through it. */
  cross(map: number, come: Arrival): void;
}

/** The race clock of a ride is far beyond everything that belongs to a start. */
const LONG_AGO = 60_000;
const [PICK, DROP] = [0xffc526, 0x2ee06a];
/** Seconds after the vehicle stands: into the air, onto the seat. */
const [HOP, SEATED] = [1.35, 1.9];
/** The same for getting off. */
const [OFF, DOWN] = [0.3, 0.85];
/** Metres at which a computer driver sets out, and up to which a driver goes on their own wheels to a passenger. */
const [SET_OUT, WORTH] = [260, 500];
/** So far before a stop a driver is set down. */
const [RUN_UP, AGAIN] = [300, 60];
/** Metres past a stop that are a miss, and that nobody would come back from. */
const [MISSED, LOST] = [12, 250];
const FADE = 0.32;
/** Seconds without a key after which a driver may have left the wheel. */
const GONE = 30;
/** Seconds until a computer driver takes it: when real ones may be there, when one is thinking about it, when there is no service. At most so many in all. */
const [SEARCH, THINKING, ALONE, LONGEST] = [15, 18, 3, 60];
/** What the receipt stays, and how long a real passenger may think about the stars. */
const [READ, STARS_BY] = [4.5, 12];
/** The same for a driver who takes every passenger, and how long the street is free for a real one before the computer calls. */
const [GLANCE, NEXT] = [2.5, 1];
/** What a computer driver drives at, m/s, and what a word from behind changes. */
const [PACE, STEP, SLOWEST, FASTEST] = [17, 4, 9, 29];

/** Metres from a gate at which the street behind it is fetched, and behind one where the road goes on. */
const [SOON, BEYOND] = [450, 5];
/** Somebody who has handed over a meal is out of sight by then, metres. */
const GOODBYE = 60;
const MEALS = { hn: ['Phở bò', 'Bún chả', 'Bánh cuốn', 'Chả cá', 'Trà chanh'], sg: ['Cơm tấm', 'Hủ tiếu', 'Bánh mì', 'Trà sữa', 'Bún bò'] };
/** How many orders are meals when a driver takes both. */
const HUNGRY = 0.5;

const hold = new Quaternion();
const from = new Vector3();
const aim = new Vector3();
const anyOf = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** Out on the road for others, or taken along by somebody: from the moment the street is there until the player has had enough. */
export class Ride extends Road {
  readonly hud: Hud;
  readonly board: Board;
  protected fleet: Fleet;
  /** What the player does with their own hands; null when somebody else drives. */
  private readonly car: Car | null;
  private bot: Bot | null = null;
  /** Another player who drives. */
  private remote: RemoteCar | null = null;
  private heard = false;
  private body: Pose & { s: number; d: number };
  /** Whoever drives, and whoever is taken along. */
  private driver: Rider;
  private guest: Rider;
  private trip: Trip | null = null;
  private job: Job | null = null;
  /** Whoever wants the meal stands at the kerb. */
  private served = false;
  /** The ways to other streets: all of them while nobody waits, the one that matters during a trip. */
  private readonly gates: readonly RoadGate[];
  private readonly arches: GatesView | null = null;
  private arch: GatesView | null = null;
  private soon = -1;
  private crossing: (() => void) | null = null;
  private from = 0;
  private to = 0;
  private fare = 0;

  private walker!: Walker;
  private readonly spares: { dispose(): void }[] = [];
  private readonly line: RideLine;
  private readonly marker = new Marker();
  /** 0 the driver, 1 the passenger. */
  private readonly bubbles = new Bubbles(2);
  private readonly chase: ChaseCamera;
  private readonly controls = noInput();
  private readonly horns = new Horns(1);

  private raceMs = LONG_AGO;
  /** Seconds since the driver pressed anything. */
  private idleFor = 0;
  /** Until the next passenger calls, or the next driver answers. */
  private wait = 5;
  /** A driver has taken the order. */
  private found = false;
  private asked: Offer | null = null;
  /** Said yes to it; the service has not. */
  private taken: Offer | null = null;
  /** The passenger of this trip is another player. */
  private live = false;
  private leap: { t: number; go: (() => void) | null; roll?: boolean } | null = null;
  /** From the camera beside the road to the one behind the vehicle. */
  private near = 0;
  private quiet = 0;
  private paid = 0;
  private seated = false;
  private pace = PACE;
  private over = false;
  /** Keys held in the last step, to notice a new one. */
  private pressed = 0;
  private drag = 0;

  constructor(stage: Stage, private readonly keys: Keys, sound: Sound, readonly setup: RideSetup, private readonly hooks: RideHooks, governor: Governor) {
    super(stage, sound, setup.map, setup.art.street, 1, setup, governor);
    const { map, me, order, come } = setup;
    this.gates = order ? [] : roadGates(map);
    const { track, scene } = this;
    this.driver = order ? stranger(Math.random, me.name, order.wheels) : me;
    this.guest = order ? me : stranger(Math.random, me.name, 2);
    const { wheels } = carOf(this.driver.look);
    this.fleet = this.cast();
    this.labels.push(this.marker.group, this.bubbles.mesh);
    scene.add(...this.labels);
    this.chase = new ChaseCamera(stage.camera, this.calm, wheels === 2);
    this.board = new Board(map, setup.take, (all) => {
      hooks.taking(all);
      if (all) this.wait = Math.min(this.wait, NEXT);
    });
    if (setup.take) this.wait = NEXT;
    if (this.gates.length) {
      this.arches = new GatesView(this.gates.map((g) => ({ at: g, map: g.to.map, by: g.by, half: g.half })));
      scene.add(this.arches.group);
    }

    if (order) {
      this.car = null;
      const bot = (this.bot = new Bot(track, 0.5, 3));
      this.body = bot;
      const places = PLACES[map];
      [this.from, this.to] = [order.from, order.to];
      this.trip = new Trip(track, places[order.from].s, places[order.to].s);
      this.fare = price(this.trip!.metres, wheels);
      bot.place(-track.start, 0);
      this.wait = SEARCH;
      this.stand(this.trip!.pick);
      this.board.searching(this.fare, hooks.cancelled);
    } else {
      const car = (this.car = new Car(track, specOf(me.look)));
      if (wheels === 2) car.girth = 0.6;
      this.body = car;
      this.near = 1;
      if (come) {
        const { s } = this.gates.find((g) => g.place === come.gate)!;
        car.place(s + BEYOND - track.start, come.d);
        car.speed = come.speed;
        this.wait = Math.max(NEXT, come.wait);
        if (come.job) this.carry(come.job);
      } else car.place(PLACES[map][0].s + 40 - track.start, 2);
    }
    this.chase.snap(this.body);
    this.hud = new Hud([{ slot: 0, name: this.driver.name, color: css(paintOf(this.driver.look)), own: true }], 1, track, wheels, this.driver.look[KINDS.indexOf('who')], hooks.pause);
    this.hud.el.classList.add('ride', order ? 'guest' : 'driving');
    this.hud.el.append(this.board.el);
    if (!order) this.hud.el.append(this.board.toggle);
    this.hud.el.prepend(this.board.veil);
    this.line = setup.line({
      offer: (o) => {
        const metres = distance(track, PLACES[map][o.from]?.s ?? NaN, PLACES[map][o.to]?.s ?? NaN);
        if (this.paused || this.trip || !(metres > 0)) this.line.take(false);
        else this.ask({ ...o, metres, fare: price(metres, wheels) });
      },
      gone: () => this.withdrawn(),
      asked: () => {
        if (this.found || this.seconds > LONGEST) return;
        this.wait = Math.max(this.wait, THINKING);
        this.hud.say('Có tài xế đang xem cuốc của bạn', 2200);
      },
      found: (name, look) => this.meet({ name, look }),
      step: (n) => {
        if (this.trip && this.remote) this.turn(this.trip.go(PHASES[n]));
      },
      said: (n) => this.hear(n),
      rated: (stars) => this.rated(stars),
      lost: () => (this.car ? this.deserted() : this.relieve()),
      state: (s, clock) => {
        this.remote?.receive(s, clock);
        this.heard = true;
      },
    });
    if (order) this.line.order(order.from, order.to);
  }

  /** Vehicle and passenger for whoever drives. */
  private cast(): Fleet {
    const { setup: { art }, stage, street: { air }, scene } = this;
    const { night } = art.street.pack.head;
    const { model } = carOf(this.driver.look);
    const fleet = new Fleet([this.driver], art.garage, stage.detail, air, night, stage.spot, this.effects);
    this.walker = new Walker(air, art.people, (art.garage.hi.get(model) ?? art.garage.lo.get(model))!, fleet.above, { fine: stage.detail > 0, smooth: stage.smooth, night });
    scene.add(fleet.group, this.walker.group);
    return fleet;
  }

  /** With another player nothing can stand still. */
  get online(): boolean {
    return this.line.real;
  }

  private get two(): boolean {
    return FRAMES[carOf(this.driver.look).model].two;
  }

  protected get middle(): Pose {
    return this.body;
  }

  set thumbs(on: boolean) {
    if (this.car) this.car.autoMini = on;
  }

  face(n: number): void {
    this.speak(this.setup.order ? 1 : 0, n);
    this.line.say(n);
  }

  /** Enter and Backspace. */
  answer(yes: boolean): void {
    if (this.asked) this.decide(yes);
  }

  /** A finger or the mouse moves over the street: a passenger looks around. */
  look(dx: number): void {
    if (this.setup.order) this.drag = clamp(this.drag + dx * 0.006, -2.6, 2.6);
  }

  private speak(who: 0 | 1, n: number): void {
    this.bubbles.say(who, n);
    this.sound.play('pop');
  }

  /** The part of a job that lies on this street. */
  private carry(job: Job): void {
    const { track, gates, setup: { map, come } } = this;
    const { errand: { from, to, way, metres }, leg, since, guest, fare, meal } = job;
    const lane = gates.find((g) => g.place === way[leg].gate);
    // Over the whole road: nobody has to aim with somebody behind them.
    const gate = lane ? { ...lane, d: 0, x: track.x[lane.i], z: track.z[lane.i], half: track.hw[lane.i] } : null;
    this.job = job;
    this.served = false;
    this.guest = guest;
    this.fare = fare;
    this.from = from;
    this.to = to;
    const at = PLACES[map];
    this.trip = new Trip(track, leg ? gates.find((g) => g.place === come!.gate)!.s : at[from].s, gate ? gate.s : at[to].s, { gate, metres, since });
    if (gate) {
      this.arch = new GatesView([{ at: gate, map: gate.to.map, by: gate.by, half: gate.half }]);
      this.scene.add(this.arch.group);
      this.hooks.nearing((this.soon = gate.to.map));
    }
    if (!leg) return;
    if (meal) this.fleet.load(0, true);
    else {
      this.seated = true;
      this.fleet.board(0, guest);
    }
    this.aim();
  }

  /** Where this street's part of the way ends: the kerb, with whoever waits for a meal, or the gate. */
  private aim(): void {
    const { trip, arch, job } = this;
    if (arch) return this.marker.show(null);
    if (!job?.meal) return this.marker.show(trip!.drop, DROP);
    this.served = true;
    this.stand(trip!.drop);
  }

  /** The trip is over, however it has ended. */
  private finish(): void {
    this.trip = this.job = null;
    this.fleet.load(0, false);
    if (!this.arch) return;
    this.scene.remove(this.arch.group);
    this.arch.dispose();
    this.arch = null;
  }

  /** Whether that gate is open to the driver now. */
  private opens(g: RoadGate): boolean {
    const { trip, job } = this;
    if (trip) return trip.phase === 'riding' && job !== null && job.errand.way[job.leg].gate === g.place;
    return !this.taken && !this.live;
  }

  /** Through a gate: nobody is asked, and nothing stops. */
  private pass(before: number, car: Car): void {
    if (this.leap) return;
    for (const g of this.gates) {
      if (!this.opens(g) || !passes(this.track, g, before, car, this.trip !== null)) continue;
      const { job, trip, asked, wait } = this;
      if (asked?.id) this.line.take(false);
      if (asked) this.board.clear();
      this.asked = null;
      const on: Arrival = {
        gate: g.to.place, d: car.d, speed: car.speed, wait: Math.max(wait, 0),
        job: job && { ...job, leg: job.leg + 1, since: { seconds: trip!.seconds, walls: trip!.walls, spilt: trip!.spilt } },
      };
      this.sound.play('pad');
      this.leap = { t: 0, roll: true, go: () => (this.crossing = () => this.hooks.cross(g.to.map, on)) };
      this.board.dark(true);
      return;
    }
  }

  /** The passenger waits at the kerb and looks out for the vehicle. */
  private stand(stop: Stop, who = this.guest): void {
    const { walker } = this;
    walker.dress(who.look, who.name);
    walker.do('idle');
    this.putDown(stop, 1);
    this.seated = false;
    this.marker.show(stop, stop === this.trip?.pick ? PICK : DROP);
  }

  /** On the way between the kerb (1) and the seat (0). */
  private putDown(stop: Stop, share: number): void {
    const { walker, track, body } = this;
    const i = Math.round(stop.s / track.ds) % track.n;
    const out = track.hw[i] - 0.45 - stop.d;
    const [cos, sin] = [Math.cos(stop.yaw), Math.sin(stop.yaw)];
    // Along the road it is where the vehicle came to stand, once there is one to get on.
    const [kx, kz] = [stop.x - cos * out, stop.z + sin * out];
    const yaw = stop.yaw + Math.PI * 0.72;
    if (share >= 1) return walker.place(kx, stop.y, kz, yaw, stop.y, stop.s, stop.d + out);
    const frame = FRAMES[carOf(this.driver.look).model];
    const [sx, sy, sz] = frame.two ? [0, frame.hip[1] - 0.92, frame.hip[2] - 0.37] : [-frame.half.w, 0.05, frame.hip[2]];
    const [c, s] = [Math.cos(body.yaw), Math.sin(body.yaw)];
    const [px, pz] = [body.x + c * sx + s * sz, body.z - s * sx + c * sz];
    walker.place(lerp(px, kx, share), lerp(body.y + sy, stop.y, share) + Math.sin(share * Math.PI) * 0.45, lerp(pz, kz, share), lerp(body.yaw, yaw, smoothstep(0, 1, share)), stop.y, stop.s, stop.d + out * share);
  }

  // --- simulation ---------------------------------------------------------------------------------------------------------

  protected step(dt: number): void {
    this.raceMs += dt * 1000;
    const { car, trip } = this;
    if (car) {
      this.idleFor = Object.values(this.keys.input).some(Boolean) ? 0 : this.idleFor + dt;
      this.obey(car, dt);
      const { s } = car;
      car.step(dt, this.controls, this.raceMs);
      this.pass(s, car);
      if (car.drifting) trip?.slide(dt);
      if (car.events & (EV.WALL | EV.LAND) && trip?.phase === 'riding') this.jolt();
    }
    if (!trip || (!car && !this.found) || this.leap?.go) return;
    if (this.remote) return trip.pass(dt);
    const next = trip.step(dt, this.body);
    if (!next) return;
    this.line.step(PHASES.indexOf(next));
    this.turn(next);
  }

  private obey(car: Car, dt: number): void {
    const { controls: c, keys: { input }, trip } = this;
    const still = trip?.phase === 'boarding' || trip?.phase === 'leaving' || (this.leap !== null && !this.leap.roll);
    c.brake = !still && input.brake;
    c.left = !still && input.left;
    c.right = !still && input.right;
    c.turn = still ? 0 : input.turn;
    c.drift = !still && input.drift;
    c.nitro = !still && input.nitro;
    c.mini = !still && input.mini;
    c.reset = !still && input.reset;
    c.horn = input.horn;
    c.gas = !still && (input.gas || (car.autoMini && !input.brake));
    // Nobody drives off while somebody has one leg in the air.
    if (still) car.speed *= 1 - damp(9, dt);
    const { target } = trip ?? { target: null };
    if (!target || still) return;
    const past = -ahead(this.track, car.s, target);
    if (past > LOST || (past > MISSED && c.reset)) {
      c.reset = false;
      this.jump(() => this.before(target, AGAIN));
    }
  }

  private before(stop: Stop, by: number): void {
    const { track, car } = this;
    const s = track.open ? Math.max(4, stop.s - by) : stop.s - by;
    car!.place(s - track.start, 1);
    this.chase.snap(car!);
  }

  /** Behind a dark screen. */
  private jump(go: () => void): void {
    if (this.leap) return;
    this.leap = { t: 0, go };
    this.board.dark(true);
  }

  private jolt(): void {
    this.trip!.bump();
    // A real one says so themselves.
    if (this.quiet > 0 || this.live) return;
    this.quiet = 2.5;
    if (this.job?.meal) return this.hud.say(`${anyOf(['Coi chừng đổ!', 'Nước lèo văng rồi!', 'Nhẹ tay thôi!'])} Còn ${this.whole}`, 1800);
    this.speak(1, 5);
    this.hud.say(`${this.guest.name}: ${anyOf(['Ối, từ từ thôi!', 'Trời ơi, cái mông tôi!', 'Chạy cẩn thận giùm!'])}`, 1800);
  }

  // --- what happens on the way --------------------------------------------------------------------------------------------

  /** How much of the meal is left. */
  private get whole(): string {
    return `${Math.round((1 - this.trip!.spilt) * 100)}%`;
  }

  private turn(phase: Trip['phase']): void {
    const { trip, hud, sound, bot, walker, setup, car, job } = this;
    const meal = job?.meal;
    const { map } = setup;
    if (phase === 'boarding') {
      walker.do(meal ? 'idle' : 'ready');
      this.marker.show(null);
      if (!meal) walker.helmet(this.two);
      sound.play('land');
      hud.brief(meal ? `Đang lấy ${meal.toLowerCase()}` : car ? `${this.guest.name} đang ${this.two ? 'đội nón, leo xe' : 'lên xe'}` : this.two ? 'Đội nón rồi leo lên xe' : 'Lên xe, nhớ thắt dây an toàn');
      if (!car) this.card();
    } else if (phase === 'riding') {
      // Whoever cooked it still stands there; the one who eats it comes out later.
      if (!meal) this.aim();
      else {
        this.marker.show(this.arch ? null : trip!.drop, DROP);
        this.fleet.load(0, true);
        this.speak(1, 0);
      }
      sound.play('go');
      bot?.call(trip!.drop, this.pace);
      if (job) hud.say(meal ? `Giao ${meal.toLowerCase()} tới ${goalOf(job.errand).place}, đừng làm đổ!` : this.live ? `Chở ${this.guest.name} tới ${PLACES[map][this.to].name} thôi!` : `Đi ${goalOf(job.errand).place} nha!`, 2200);
      else this.card();
    } else if (phase === 'leaving') {
      hud.brief('Tới nơi rồi');
      if (!car) this.card();
      this.marker.show(null);
      sound.play('lap');
    } else if (phase === 'done') {
      if (car) this.settle();
      // Not before this picture is drawn: the street is gone afterwards.
      else this.over = true;
    }
  }

  /** Stars that go with a name, as others have given them. */
  private get rating(): string {
    let sum = 0;
    for (const c of this.driver.name) sum += c.codePointAt(0)!;
    return (4.5 + (sum % 6) / 10).toFixed(1).replace('.', ',');
  }

  /** The passenger wants it faster or slower. */
  private urge(by: 1 | -1): void {
    if (this.trip?.phase !== 'riding' || !this.bot) return;
    if (this.remote) {
      this.line.say(by > 0 ? FASTER : SLOWER);
      this.speak(1, by > 0 ? 1 : 0);
      return this.hud.say(by > 0 ? 'Bạn: Nhanh lên bác tài ơi!' : 'Bạn: Từ từ thôi bác tài!', 1800);
    }
    const next = clamp(this.pace + by * STEP, SLOWEST, FASTEST);
    const { name } = this.driver;
    this.hud.say(next === this.pace ? `${name}: ${by > 0 ? 'Hết ga rồi đó!' : 'Chậm nữa là đi bộ luôn á!'}` : `${name}: ${by > 0 ? 'Ôm chắc nha!' : 'Ok, đi từ từ ngắm phố'}`, 1800);
    this.speak(0, by > 0 ? 1 : 0);
    this.pace = next;
    this.bot.call(this.trip.drop, next);
  }

  /** Paid, and free for the next one. */
  private settle(): void {
    const { trip, hud, guest, fare } = this;
    this.hooks.earned(fare, this.job?.meal ? 'meal' : 'ride');
    if (this.live) {
      this.board.receipt(guest.name, fare, null, 0);
      this.sound.play('coin');
      this.walker.do('idle');
      this.paid = STARS_BY;
    } else this.judged(this.job?.meal ? starsForMeal(trip!) : starsFor(trip!));
    this.finish();
    this.lull(6 + Math.random() * 6);
    hud.brief(null);
  }

  private judged(stars: number): void {
    const { guest, fare } = this;
    const tip = tipFor(fare, stars);
    if (tip) this.hooks.earned(tip, 'tip');
    this.board.receipt(guest.name, fare, stars, tip);
    this.sound.play('coin');
    if (!this.live) this.speak(1, stars === 5 ? 4 : stars >= 3 ? 0 : 2);
    this.walker.do(stars === 5 ? 'dance' : 'idle');
    this.live = false;
    this.paid = this.board.auto ? GLANCE : READ;
    this.lull(this.wait);
  }

  /** So long nobody calls; whoever takes every passenger wants the next one as soon as the last one has been seen off. */
  private lull(seconds: number): void {
    this.wait = this.board.auto ? Math.max(0, this.paid) + NEXT : seconds;
  }

  private leave(): void {
    const { driver, trip, fare } = this;
    this.hooks.arrived({ driver, from: this.from, to: this.to, metres: trip!.metres, fare, real: this.remote !== null });
  }

  // --- with another player ------------------------------------------------------------------------------------------------

  /** The passenger has made up their mind, unless the next ride has begun. */
  private rated(stars: number): void {
    if (this.live && !this.trip && this.paid > 0) this.judged(stars);
  }

  private hear(n: number): void {
    const other = this.car ? 1 : 0;
    if (n < FASTER) return this.speak(other, n);
    this.speak(other, n === FASTER ? 1 : 0);
    this.hud.say(`${this.guest.name}: ${n === FASTER ? 'Nhanh lên bác tài ơi!' : 'Từ từ thôi bác tài!'}`, 1800);
  }

  private withdrawn(): void {
    if (!this.asked?.id && !this.taken) return;
    this.asked = this.taken = null;
    this.lull(this.wait);
    this.board.clear();
    this.hud.say('Khách không đợi nữa', 1800);
  }

  /** The service has brought the two together. */
  private meet(other: Rider): void {
    // What stood still for a pause goes on now.
    this.pause = false;
    if (this.car) {
      const { taken } = this;
      this.taken = null;
      if (!taken) return;
      this.live = true;
      return this.begin({ ...taken, ...other });
    }
    const { track, trip, scene } = this;
    const { pick } = trip!;
    scene.remove(this.fleet.group, this.walker.group);
    this.spares.push(this.fleet, this.walker);
    this.driver = other;
    this.fleet = this.cast();
    this.stand(pick);
    const remote = (this.remote = new RemoteCar(track));
    remote.place(pick.x, pick.y, pick.z, pick.yaw, ((track.open ? Math.max(3, pick.s - RUN_UP) : pick.s - RUN_UP) - track.start) / track.span);
    remote.step(0, 0);
    this.body = remote;
    this.accepted();
  }

  /** The passenger has gone away. Whoever has driven them part of the way is paid all the same. */
  private deserted(): void {
    const { trip, guest, hud, fare } = this;
    if (!trip) return;
    const due = trip.phase === 'riding' || trip.phase === 'leaving';
    hud.say(due ? `${guest.name} rớt mạng, app vẫn trả bạn ${fare} xu` : `${guest.name} hủy chuyến rồi`, 3000);
    if (due) this.hooks.earned(fare, 'ride');
    this.finish();
    this.live = this.seated = false;
    this.marker.show(null);
    this.fleet.board(0, null);
    this.walker.hide();
    this.lull(5);
  }

  /** The driver has gone away: a computer driver goes on from there. */
  private relieve(): void {
    const { track, trip, body, hud, bot } = this;
    const target = trip?.target;
    if (!trip || !target) return;
    const before = this.driver.name;
    this.driver = { ...this.driver, name: stranger(Math.random, before, 2).name };
    const left = ahead(track, body.s, target);
    const coming = trip.phase === 'coming';
    // One who was still far away, or has driven past, is not worth waiting for: another one sets out nearby.
    if (coming && (!this.heard || left < -LONG || left > WORTH)) this.approach();
    else {
      bot!.place(body.s - track.start, body.d, body.speed);
      if (left < -LONG) this.jump(() => bot!.place(Math.max(3, target.s - AGAIN) - track.start, 0));
      bot!.call(target, coming ? 15 : this.pace);
    }
    this.body = bot!;
    this.remote = null;
    hud.say(`${before} rớt mạng, ${this.driver.name} chở tiếp`, 3000);
    this.card();
  }

  /** Who drives, with what one can do about it just now. */
  private card(): void {
    const { board, driver, trip, hooks } = this;
    const { phase } = trip!;
    board.driver(driver.name, driver.look, this.rating, phase === 'coming' ? hooks.cancelled : null, phase === 'riding' ? (by) => this.urge(by) : undefined);
  }

  /** Whoever drives waits for somebody who calls. */
  private idle(dt: number): void {
    const { car, track, setup: { map }, board } = this;
    if (this.paid > 0 && (this.paid -= dt) <= 0) {
      board.clear();
      this.live = false;
    }
    // A road with an end begins again.
    if (track.open && car!.s > track.start + track.span - 130 && !this.leap) this.jump(() => this.before({ ...stopAt(track, PLACES[map][0].s), s: PLACES[map][0].s + 60 }, 0));
    this.wait -= dt;
    if (this.paid > 0 || this.taken) return;
    const { jobs } = this.setup;
    if (jobs !== 'meal') this.line.free();
    if (this.asked) return board.step(dt);
    if (this.wait > 0 || this.leap) return;
    const errand = someErrand(map, Math.random);
    const meal = jobs === 'meal' || (jobs === 'all' && Math.random() < HUNGRY) ? anyOf(MEALS[MAPS[map].city === 'hn' ? 'hn' : 'sg']) : undefined;
    this.ask({ id: 0, ...stranger(Math.random, this.driver.name, 2), from: errand.from, to: errand.to, metres: errand.metres, fare: errandFee(errand, carOf(this.driver.look).wheels), errand, meal });
  }

  private ask(o: Offer): void {
    this.asked = o;
    const m = distance(this.track, this.body.s, PLACES[this.setup.map][o.from].s);
    this.sound.play('bottle');
    this.board.offer(o, m > WORTH ? RUN_UP : m, (yes) => this.decide(yes), this.idleFor < GONE);
  }

  private decide(yes: boolean): void {
    const o = this.asked!;
    this.asked = null;
    this.board.clear();
    this.wait = 5 + Math.random() * 5;
    if (o.id) {
      this.line.take(yes);
      if (yes) this.taken = o;
      return;
    }
    if (!yes) return;
    this.line.busy();
    this.begin(o);
  }

  private begin(o: Offer): void {
    this.sound.play('click');
    if (this.board.auto) this.hud.say(o.meal ? `Đã nhận đơn ${o.meal.toLowerCase()} của ${o.name}` : `Đã nhận cuốc của ${o.name}`, 2200);
    const errand = o.errand ?? { from: o.from, to: o.to, metres: o.metres, way: [{ map: this.setup.map, metres: o.metres, gate: null }] };
    this.carry({ errand, guest: { name: o.name, look: o.look }, fare: o.fare, meal: o.meal ?? null, leg: 0 });
    const { pick } = this.trip!;
    this.stand(pick, o.meal ? stranger(Math.random, o.name, 2) : undefined);
    const m = ahead(this.track, this.body.s, pick);
    if (m < 40 || m > WORTH) this.jump(() => this.before(pick, RUN_UP));
  }

  /** The passenger waits for a driver, then for the vehicle. */
  private search(dt: number): void {
    if (this.found) return;
    if (this.line.down) this.wait = Math.min(this.wait, ALONE);
    if ((this.wait -= dt) > 0) return;
    this.line.busy();
    this.approach();
    this.accepted();
  }

  /** The computer driver sets out. */
  private approach(): void {
    const { bot, track, trip } = this;
    const { pick } = trip!;
    bot!.place((track.open ? Math.max(3, pick.s - SET_OUT) : pick.s - SET_OUT) - track.start, 0);
    bot!.call(pick, 15);
  }

  private accepted(): void {
    this.found = true;
    this.card();
    this.hud.say(`${this.driver.name} đã nhận cuốc`, 2200);
    this.sound.play('lap');
  }

  // --- once per frame -----------------------------------------------------------------------------------------------------

  protected draw(dt: number): void {
    const { car, bot, remote, body, fleet, trip, walker, marker, board } = this;
    this.seconds += dt;
    this.quiet -= dt;
    if (dt > 0) {
      if (this.leap) this.fall(this.leap, dt);
      this.line.tick(dt, car ?? undefined);
      if (remote) remote.step(dt, this.line.clock);
      else if (bot && this.found) bot.step(dt, this.raceMs, bot.progress);
      if (car && !trip) this.idle(dt);
      else if (!car) this.search(dt);
      this.ends();
    }
    const there = car !== null || (this.found && (!remote || this.heard));
    fleet.begin(dt);
    this.bubbles.begin(dt);
    if (there) fleet.place(0, body, dt, this.spotOf(body), this.far(body));
    else fleet.hide(0);
    fleet.commit();
    walker.update(dt);
    marker.update(dt);
    if (this.arches) {
      this.arches.group.visible = !trip && !this.taken && !this.live;
      this.arches.update(dt);
      this.arch?.update(dt);
      if (car && !trip && this.often) this.foresee(car);
    }
    const top = body.y + (FRAMES[carOf(this.driver.look).model].two ? 2.1 : 1.8);
    this.bubbles.place(0, body.x, top + 0.4, body.z, there);
    const { position: feet } = walker.group;
    if (this.seated) this.bubbles.place(1, body.x - Math.sin(body.yaw) * 0.4, top + 0.7, body.z - Math.cos(body.yaw) * 0.4);
    else this.bubbles.place(1, feet.x, feet.y + 2.2, feet.z, walker.group.visible);

    if (car) this.happen(car, dt);
    else this.sit(dt);
    if (dt > 0 && this.horns.step(0, (body.horn ?? 0) > 0, dt)) this.sound.honk(carOf(this.driver.look).model, 1);
    this.film(dt);
    this.scenery(dt, body);
    if (dt > 0) this.sound.drive(there ? body : null, car ? this.controls.gas : body.speed > 3);
    board.el.classList.toggle('asking', this.asked !== null);
    this.show();
    this.frames++;
    if (this.over) this.leave();
    this.crossing?.();
  }

  /** The street behind the next gate is fetched in time. */
  private foresee(car: Car): void {
    let [next, least] = [-1, SOON];
    for (const g of this.gates) {
      const m = ahead(this.track, car.s, g);
      if (m > 0 && m < least) [next, least] = [g.to.map, m];
    }
    if (next >= 0 && next !== this.soon) this.hooks.nearing((this.soon = next));
  }

  private fall(leap: NonNullable<Ride['leap']>, dt: number): void {
    leap.t += dt;
    if (leap.go && leap.t >= FADE) {
      leap.go();
      leap.go = null;
      this.board.dark(false);
    } else if (leap.t >= FADE * 2) {
      this.leap = null;
    }
  }

  /** Getting on and off. */
  private ends(): void {
    const { trip, walker, fleet, guest } = this;
    if (this.job?.meal) return this.hand();
    if (trip?.phase === 'riding' && !this.seated) {
      this.sitDown();
    } else if (trip?.phase === 'boarding') {
      if (this.seated) return;
      const q = clamp((trip.since - HOP) / (SEATED - HOP), 0, 1);
      if (q > 0) this.putDown(trip.pick, 1 - q);
      if (q === 1) this.sitDown();
    } else if (trip?.phase === 'leaving') {
      const q = clamp((trip.since - OFF) / (DOWN - OFF), 0, 1);
      if (q > 0 && this.seated) {
        this.seated = false;
        fleet.board(0, null);
        walker.dress(guest.look, guest.name);
        walker.helmet(this.two);
      }
      if (q > 0) this.putDown(trip.drop, q);
      if (q === 1) walker.helmet(false);
    } else if (!trip && walker.group.visible) {
      // Out of sight, out of the street.
      const { position: p } = walker.group;
      if (Math.hypot(p.x - this.body.x, p.z - this.body.z) > 60) walker.hide();
    }
  }

  /** A meal: from whoever cooked it, who stays behind, to whoever is hungry. */
  private hand(): void {
    const { trip, walker, fleet, body } = this;
    if (trip?.phase === 'riding') {
      const { position: p } = walker.group;
      if (this.served || Math.hypot(p.x - body.x, p.z - body.z) < GOODBYE) return;
      if (this.arch) walker.hide();
      else this.aim();
    } else if (trip?.phase === 'leaving' && trip.since > OFF) fleet.load(0, false);
  }

  private sitDown(): void {
    this.seated = true;
    this.walker.hide();
    this.fleet.board(0, this.guest);
    this.sound.play('land');
  }

  /** Beside the road while the passenger waits, behind the vehicle once it goes. */
  private film(dt: number): void {
    const { chase, body, trip, setup: { order }, stage: { camera } } = this;
    if (!order) {
      chase.view = this.sight;
      chase.behind = this.keys.behind;
      return chase.update(dt, body);
    }
    this.near = clamp(this.near + (this.seated || trip?.phase === 'leaving' ? dt / 1.3 : 0), 0, 1);
    const q = smoothstep(0, 1, this.near);
    if (q === 0) chase.snap(body);
    chase.update(dt, body);
    if (q === 1) return;
    const { pick } = trip!;
    const { position: feet } = this.walker.group;
    const [cos, sin] = [Math.cos(pick.yaw), Math.sin(pick.yaw)];
    /** Metres to the left and forwards of the passenger. */
    const at = (out: Vector3, left: number, on: number, up: number): Vector3 => out.set(feet.x + cos * left + sin * on, pick.y + up, feet.z - sin * left + cos * on);
    from.copy(camera.position);
    hold.copy(camera.quaternion);
    at(camera.position, 1.1 + Math.sin(this.seconds * 0.25) * 0.25, 4.6, 1.6);
    const eye = at(aim, 1.0, -4, 1.15);
    camera.lookAt(eye);
    camera.position.lerp(from, q);
    // Around the two on the vehicle, over the road, not through them.
    const out = Math.sin(q * Math.PI);
    camera.position.x += cos * out * 3.6;
    camera.position.z -= sin * out * 3.6;
    camera.position.y += out * 0.8;
    camera.quaternion.slerp(hold, q);
  }

  /** What a passenger does with the keys. */
  private sit(dt: number): void {
    const { keys: { input }, chase, fleet } = this;
    const now = (input.gas ? 1 : 0) | (input.brake ? 2 : 0);
    const fresh = now & ~this.pressed;
    this.pressed = now;
    if (fresh & 1) this.urge(1);
    if (fresh & 2) this.urge(-1);
    const side = Number(input.left) - Number(input.right);
    if (side) this.drag = clamp(this.drag + side * dt * 1.9, -2.6, 2.6);
    else this.drag *= 1 - damp(0.5, dt);
    chase.swing += (this.drag - chase.swing) * damp(8, dt);
    if (this.seated) fleet.glance(0, chase.swing);
  }

  private happen(car: Car, dt: number): void {
    const { sound, hud } = this;
    const e = car.events;
    car.events = 0;
    if (e & EV.MINI) sound.play('mini');
    if (e & EV.NITRO) sound.play('nitro');
    if (e & EV.BOTTLE) sound.play('bottle');
    if (e & EV.PAD) sound.play('pad');
    if (e & (EV.WALL | EV.LAND)) {
      sound.play(e & EV.WALL ? 'wall' : 'land');
      this.chase.shake(0.7);
    }
    if (e & EV.WALL) this.scrape(car);
    if (e & EV.NITRO && this.trip?.phase === 'riding') this.speak(1, 1);
    hud.driver.update(dt, car.drifting, (e & EV.PAD) !== 0, car.speed / car.spec.vMax);
    hud.wheel.set(car.steer);
  }

  private show(): void {
    const { hud, body, car, trip, setup: { order } } = this;
    hud.update(0, 0, body.speed, car?.gauge ?? 0, car?.bottles ?? 0, car?.offers ?? false, 0);
    if (this.often) this.guide();
    if (this.frames % 3 !== 0) return;
    hud.map.clear();
    if (!trip) for (const g of this.gates) hud.map.dot(g.x, g.z, '#35b8ff');
    const target = trip?.target;
    if (target) hud.map.dot(target.x, target.z, css(target === trip!.pick ? PICK : DROP));
    if (order && !this.seated && target) hud.map.dot(this.walker.group.position.x, this.walker.group.position.z, '#fff');
    if (car || this.found) hud.map.arrow(body.x, body.z, body.yaw, '#ffc526');
  }

  /** Where to, and how far it still is. */
  private guide(): void {
    const { hud, trip, setup: { map, order }, track, body, guest, driver } = this;
    const target = trip?.target;
    if (!target || (order && !this.found)) {
      hud.dial('');
      return hud.brief(order ? `Đón ở ${PLACES[map][this.from].name}` : this.asked || this.taken || this.paid > 0 ? null : 'Đang đợi cuốc, chạy qua cổng sáng là sang phố khác');
    }
    const m = ahead(track, body.s, target);
    if (trip!.phase === 'boarding' || trip!.phase === 'leaving') return hud.dial('');
    const past = !order && m < -MISSED;
    hud.dial(past ? 'Lố rồi!' : m < 12 ? 'Dừng lại' : km(m));
    const { job } = this;
    const goal = job && goalOf(job.errand);
    const place = trip!.phase !== 'coming' && goal ? goal.place : PLACES[map][trip!.phase === 'coming' ? this.from : this.to].name;
    if (job && goal && trip!.phase === 'riding' && !past) {
      const over = this.arch ? `Sang ${MAPS[job.errand.way[job.leg + 1].map].name}, tới ${place}` : `Tới ${place}`;
      if (!job.meal) return hud.brief(over);
      const left = Math.ceil(deadline(trip!.metres) - trip!.seconds);
      return hud.brief(`${over}. ${left > 0 ? `Còn ${left} giây` : 'Trễ rồi'}, món còn ${this.whole}`, left <= 0);
    }
    hud.brief(past ? (this.car?.autoMini ? 'Bấm nút vòng tròn để quay lại' : 'Nhấn R để quay lại') : trip!.phase === 'coming' ? (order ? `${driver.name} đang tới` : job?.meal ? `Lấy ${job.meal.toLowerCase()} ở ${place}` : `Đón ${guest.name} ở ${place}`) : `Tới ${place}`, past);
  }

  protected clear(): void {
    this.line.close();
    for (const spare of this.spares) spare.dispose();
    this.arches?.dispose();
    this.arch?.dispose();
    this.walker.dispose();
    this.marker.dispose();
    this.bubbles.dispose();
  }
}
