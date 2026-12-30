import type { Look } from '../shop/catalog';
import type { Pose } from '../sim/car';
import { encodeState, readSnapshot, STATE_BYTES, type CarState } from './frames';
import type { Events, Online } from './online';

/** Seconds between two tries to reach the service, and without a sign of the driver before a passenger gives up on them. */
export const REDIAL = 20;
export const SILENCE = 8;
/** Seconds between two states of the vehicle. */
const EVERY = 0.05;
const DONE = 4;

/** What a passenger can say besides the eight faces. */
export const FASTER = 8;
export const SLOWER = 9;

export type Call = Events['ride-offer'];

export interface Hears {
  /** Somebody wants to be driven; that offer does not stand any more. */
  offer(call: Call): void;
  gone(): void;
  /** A driver is thinking about it. */
  asked(): void;
  /** The two are together. */
  found(name: string, look: Look): void;
  /** What the driver has just done: 1 stands there, 2 drives off, 3 has arrived, 4 was left. */
  step(n: number): void;
  said(n: number): void;
  rated(stars: number): void;
  /** The other one is gone in the middle of it. */
  lost(): void;
  state(s: Readonly<CarState>, clock: number): void;
}

/**
 * What a ride needs of the line to the service: a place in the list of drivers or passengers for as long as the player
 * wants one, across a line that drops, and whoever comes of it. Without a service nothing ever comes, and that is fine:
 * the computer drives, and calls.
 */
export class RideLine {
  /** Together with a real player. */
  real = false;
  /** There is no service, or not now. */
  down = false;

  private wish: { kind: 'on' | 'want'; more: object } | null = null;
  private call: Call | null = null;
  private startAt = 0;
  private rest = 0;
  private silent = 0;
  private sent = 0;
  private over = false;
  private readonly packet = new DataView(new ArrayBuffer(STATE_BYTES));
  private readonly offs: (() => void)[];

  constructor(private readonly online: Online, private readonly dial: () => void, private readonly map: number, private readonly wheels: 2 | 4, private readonly hears: Hears) {
    const state = (s: Readonly<CarState>): void => hears.state(s, this.clock);
    this.offs = [
      online.on('status', (s) => {
        if (s === 'open') {
          this.down = false;
          this.ask();
        } else if (s === 'closed') {
          this.down = true;
          this.rest = REDIAL;
          this.withdraw();
          this.lose();
        }
      }),
      online.on('ride-offer', (call) => {
        if (this.wish?.kind !== 'on') return;
        this.call = call;
        hears.offer(call);
      }),
      online.on('ride-gone', ({ id }) => this.call?.id === id && this.withdraw()),
      online.on('ride-ask', () => hears.asked()),
      online.on('ride-go', ({ name, look, startAt }) => {
        // Just turned away: the service hears of that after this.
        if (!this.wish) return;
        this.call = null;
        this.real = true;
        this.over = false;
        this.silent = this.sent = 0;
        this.startAt = startAt;
        hears.found(name, look);
      }),
      online.on('ride-step', ({ n }) => {
        if (!this.real) return;
        this.finish(n);
        hears.step(n);
      }),
      online.on('ride-say', ({ n }) => hears.said(n)),
      online.on('ride-rate', ({ stars }) => hears.rated(stars)),
      online.on('ride-end', () => this.lose()),
      online.on('cars', (buffer) => {
        if (!this.real) return;
        this.silent = 0;
        readSnapshot(buffer, state);
      }),
    ];
    if (!online.connected) dial();
  }

  /** Milliseconds since the two found each other, the same for both. */
  get clock(): number {
    return this.online.now() - this.startAt;
  }

  private ask(): void {
    if (this.wish && this.online.connected) this.online.ride(this.wish.kind, { map: this.map, wheels: this.wheels, ...this.wish.more });
  }

  private set(wish: NonNullable<RideLine['wish']>): void {
    this.wish = wish;
    this.ask();
  }

  /** A driver who waits for passengers. */
  free(): void {
    if (!this.wish) this.set({ kind: 'on', more: {} });
  }

  order(from: number, to: number): void {
    this.set({ kind: 'want', more: { from, to } });
  }

  /** Has something else to do, or somebody else to drive. */
  busy(): void {
    if (!this.wish) return;
    this.wish = null;
    this.call = null;
    this.real = false;
    this.online.ride('off');
  }

  take(yes: boolean): void {
    const { call } = this;
    if (!call) return;
    // A yes may still come too late: then `gone` is what one hears.
    if (!yes) this.call = null;
    this.online.ride('take', { id: call.id, yes });
  }

  step(n: number): void {
    if (!this.real) return;
    this.online.ride('step', { n });
    this.finish(n);
  }

  private finish(n: number): void {
    if (n < DONE) return;
    this.real = false;
    this.over = true;
    this.wish = null;
  }

  say(n: number): void {
    if (this.real) this.online.ride('say', { n });
  }

  /** Called with every picture: `car` is what the player drives. */
  tick(dt: number, car?: Pose & { progress: number }): void {
    if (this.down && (this.rest -= dt) <= 0) {
      this.rest = REDIAL;
      this.dial();
    }
    if (!this.real) return;
    if (car) {
      if ((this.sent += dt) < EVERY) return;
      this.sent %= EVERY;
      encodeState(this.packet, car, this.clock);
      this.online.sendState(this.packet.buffer as ArrayBuffer);
    } else if (this.wish?.kind === 'want' && (this.silent += dt) > SILENCE) {
      this.online.ride('off');
      this.lose();
    }
  }

  private withdraw(): void {
    if (!this.call) return;
    this.call = null;
    this.hears.gone();
  }

  private lose(): void {
    if (!this.real) return;
    this.real = false;
    this.wish = null;
    this.hears.lost();
  }

  close(): void {
    for (const off of this.offs) off();
    // A driver may still be waiting for stars.
    if (!this.over) this.busy();
  }
}
