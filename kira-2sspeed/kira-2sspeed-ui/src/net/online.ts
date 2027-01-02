import type { Look } from '../shop/catalog';
import type { Standing } from '../sim/cup';
import type { Mode } from '../sim/modes';
import type { Call, IceServer } from './voice';

export interface SeatView {
  slot: number;
  name: string;
  look: Look;
  ready: boolean;
  racing: boolean;
  away: boolean;
  /** Of the cup that is on. */
  points: number;
  /** Talks with the others. */
  voice?: boolean;
  /** One of `TEAMS`. */
  team?: number;
}

export interface RoomView {
  code: string;
  open: boolean;
  map: number;
  laps: number;
  mode: Mode;
  rain: boolean;
  /** Races that are added up, 1 for a single one, and how many of them are done. */
  cup: number;
  leg: number;
  phase: 'LOBBY' | 'LOADING' | 'RACING';
  host: number;
  seats: SeatView[];
}

export interface ResultRow {
  slot: number;
  name: string;
  ms: number | null;
  progress: number;
  /** Taken out before the finish. */
  out?: boolean;
  /** Where somebody catches the others: the race time at which this one was caught, 0 for the first who did, null for free. */
  caught?: number | null;
  catches?: number;
}

export type Status = 'connecting' | 'open' | 'retrying' | 'closed';

export interface Events {
  status: Status;
  joined: { room: string; slot: number; key: string };
  room: RoomView;
  load: { race: number; map: number; laps: number; mode: Mode; rain: boolean; grid: number[]; it: number };
  go: { race: number; startAt: number };
  fin: { race: number; slot: number; ms: number; closeAt: number };
  result: { race: number; map: number; laps: number; rows: ResultRow[]; cup: Standing | null };
  /** Somebody was the last one at a mark, or has left a knockout. */
  out: { race: number; slot: number; ms: number };
  /** `by` has caught somebody, who catches the others too from now on. */
  caught: { race: number; slot: number; by: number; ms: number };
  /** Somebody else uses an item, `to`: against which seat, -1 for nobody. */
  use: { race: number; slot: number; item: number; to: number; s: number; d: number };
  /** Somebody else shows a face. */
  emote: { slot: number; n: number };
  /** For `net/voice.ts`. */
  ice: { servers: IceServer[] };
  signal: Call;
  /** Rides: `net/rides.ts` knows what they mean. */
  'ride-offer': { id: number; name: string; look: Look; from: number; to: number };
  'ride-gone': { id: number };
  'ride-ask': object;
  'ride-go': { name: string; look: Look; startAt: number };
  'ride-step': { n: number };
  'ride-say': { n: number };
  'ride-rate': { stars: number };
  'ride-end': object;
  /** Out of the room: `left`, `idle`, `replaced` or `gone`. */
  left: { reason: string };
  err: { code: string };
  /** A snapshot of car states, to be read with `readSnapshot`. */
  cars: ArrayBuffer;
}

export interface Timers {
  now(): number;
  set(fn: () => void, ms: number): number;
  clear(id: number): void;
}

const browserTimers: Timers = {
  now: () => performance.now(),
  set: (fn, ms) => setTimeout(fn, ms) as unknown as number,
  clear: (id) => clearTimeout(id),
};

const RETRY_MS = [500, 1000, 2000, 4000];
/** The server keeps a seat this long. */
const SEAT_MS = 120_000;
const PING_MS = 2000;
/** Four pings without a sound: the connection is dead even if nobody said so. */
const SILENCE_MS = 8000;
const OPEN = 1;

/**
 * The line to the game service. It keeps the seat in the room across dropped connections and knows the server's clock,
 * so every player sees GO at the same moment. The messages are described in docs/protocol.md.
 */
export class Online {
  /** Round trip of the best recent ping, ms. */
  rtt = 0;

  private socket: WebSocket | null = null;
  private seat: { room: string; key: string } | null = null;
  private hello: { name: string; look: Look } = { name: '', look: [0, 0, 0, 0, 0, 0, 0] };
  private waiting: object[] = [];
  private pings: { rtt: number; offset: number }[] = [];
  private offset = 0;
  private heardAt = 0;
  private lostAt = 0;
  private tries = 0;
  private retry = 0;
  private pulse = 0;
  private readonly listeners: { [K in keyof Events]?: ((event: Events[K]) => void)[] } = {};

  constructor(
    private readonly url: string,
    private readonly open: (url: string) => WebSocket = (u) => new WebSocket(u),
    private readonly timers: Timers = browserTimers,
  ) {}

  /** Adds a listener; call the result to remove it. */
  on<K extends keyof Events>(type: K, fn: (event: Events[K]) => void): () => void {
    const list = (this.listeners[type] ??= []) as ((event: Events[K]) => void)[];
    list.push(fn);
    return () => void list.splice(list.indexOf(fn), 1);
  }

  private emit<K extends keyof Events>(type: K, event: Events[K]): void {
    for (const fn of [...(this.listeners[type] ?? [])] as ((event: Events[K]) => void)[]) fn(event);
  }

  get connected(): boolean {
    return this.socket?.readyState === OPEN;
  }

  /** The server's clock, ms. */
  now(): number {
    return this.timers.now() + this.offset;
  }

  connect(name: string, look: Look): void {
    this.hello = { name, look };
    this.seat = null;
    this.waiting = [];
    this.tries = 0;
    this.dial('connecting');
  }

  /** Hangs up for good. */
  close(): void {
    this.seat = null;
    this.hangUp();
    this.emit('status', 'closed');
  }

  private hangUp(): void {
    this.timers.clear(this.retry);
    this.timers.clear(this.pulse);
    const { socket } = this;
    this.socket = null;
    if (!socket) return;
    socket.onopen = socket.onclose = socket.onmessage = null;
    socket.close();
  }

  private dial(status: Status): void {
    this.hangUp();
    this.emit('status', status);
    let socket: WebSocket;
    try {
      socket = this.open(this.url);
    } catch {
      this.lost(''); // refused before it began, e.g. by a content policy
      return;
    }
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    this.heardAt = this.timers.now();
    socket.onopen = () => {
      this.heardAt = this.timers.now();
      this.tries = 0;
      this.send({ t: 'hello', ...this.hello });
      if (this.seat) this.send({ t: 'back', ...this.seat });
      for (const message of this.waiting.splice(0)) this.send(message);
      this.pings = [];
      this.beat(5);
      this.emit('status', 'open');
    };
    socket.onclose = (e) => this.lost(e.reason);
    socket.onmessage = (e) => this.hear(e.data);
  }

  /** Pings, a few quick ones at first to learn the clock, and notices silence. */
  private beat(quick: number): void {
    this.timers.clear(this.pulse);
    if (this.timers.now() - this.heardAt > SILENCE_MS) {
      this.hangUp();
      this.lost('');
      return;
    }
    this.send({ t: 'ping', c: this.timers.now() });
    this.pulse = this.timers.set(() => this.beat(quick - 1), quick > 0 ? 150 : PING_MS);
  }

  private lost(reason: string): void {
    this.hangUp();
    if (!this.seat) {
      this.emit('status', 'closed');
      return;
    }
    if (reason === 'replaced') return this.giveUp(reason);
    if (this.tries === 0) this.lostAt = this.timers.now();
    if (this.timers.now() - this.lostAt > SEAT_MS) return this.giveUp('gone');
    this.retry = this.timers.set(() => this.dial('retrying'), RETRY_MS[Math.min(this.tries, RETRY_MS.length - 1)]);
    this.tries++;
    this.emit('status', 'retrying');
  }

  private giveUp(reason: string): void {
    this.seat = null;
    this.emit('left', { reason });
    if (!this.socket) this.emit('status', 'closed');
  }

  /** The page is visible or the network is back: do not wait for the next try. */
  wake(): void {
    if (this.seat && !this.socket) this.dial('retrying');
    else if (this.connected && this.timers.now() - this.heardAt > PING_MS * 2) this.beat(0);
  }

  private hear(data: unknown): void {
    this.heardAt = this.timers.now();
    if (data instanceof ArrayBuffer) return this.emit('cars', data);
    let m: { t?: unknown } | null;
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    if (typeof m !== 'object' || m === null) return;
    switch (m.t) {
      case 'pong':
        return this.sync(m as unknown as { c: number; s: number });
      case 'joined': {
        const joined = m as unknown as Events['joined'];
        this.seat = { room: joined.room, key: joined.key };
        return this.emit('joined', joined);
      }
      case 'err':
        if ((m as unknown as Events['err']).code === 'gone' && this.seat) return this.giveUp('gone');
        return this.emit('err', m as unknown as Events['err']);
      case 'left':
        if (!this.seat) return; // the answer to our own leave()
        this.seat = null;
        return this.emit('left', m as unknown as Events['left']);
      case 'room':
      case 'load':
      case 'go':
      case 'fin':
      case 'out':
      case 'caught':
      case 'use':
      case 'emote':
      case 'ice':
      case 'signal':
      case 'result':
      case 'ride-offer':
      case 'ride-gone':
      case 'ride-ask':
      case 'ride-go':
      case 'ride-step':
      case 'ride-say':
      case 'ride-rate':
      case 'ride-end':
        return this.emit(m.t, m as never);
    }
  }

  private sync({ c, s }: { c: number; s: number }): void {
    const now = this.timers.now();
    const rtt = now - c;
    this.pings.push({ rtt, offset: s - (now - rtt / 2) });
    if (this.pings.length > 8) this.pings.shift();
    // The quickest answer had the least room to be lopsided.
    const best = this.pings.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    this.offset = best.offset;
    this.rtt = best.rtt;
  }

  private send(message: object): void {
    if (this.connected) this.socket!.send(JSON.stringify(message));
    else if (this.socket) this.waiting.push(message);
  }

  look(look: Look): void {
    this.hello.look = look;
    if (this.connected) this.send({ t: 'look', look });
  }

  quick(): void {
    this.send({ t: 'quick' });
  }

  create(map: number, laps: number, mode: Mode, rain: boolean, cup: number): void {
    this.send({ t: 'create', map, laps, mode, rain, cup });
  }

  join(room: string): void {
    this.send({ t: 'join', room });
  }

  leave(): void {
    this.seat = null;
    this.send({ t: 'leave' });
  }

  choose(map: number, laps: number, mode: Mode, rain: boolean, cup: number): void {
    this.send({ t: 'choose', map, laps, mode, rain, cup });
  }

  ready(on: boolean): void {
    this.send({ t: 'ready', on });
  }

  /** Over to the other one of `TEAMS`. */
  team(to: number): void {
    this.send({ t: 'team', to });
  }

  start(): void {
    this.send({ t: 'start' });
  }

  /** One that cannot go out right now would come too late. */
  emote(n: number): void {
    if (this.connected) this.send({ t: 'emote', n });
  }

  /** Talks with the others in the room, or not any more. The service forgets it with the connection. */
  voice(on: boolean): void {
    if (this.connected) this.send({ t: 'voice', on });
  }

  signal(to: number, kind: Call['kind'], sdp: string): void {
    if (this.connected) this.send({ t: 'signal', to, kind, sdp });
  }

  /** Tells the others what has been thrown or dropped, at `s` along the lap and `d` to the right. */
  use(race: number, item: number, to: number, s: number, d: number): void {
    if (this.connected) this.send({ t: 'use', race, item, to, s, d });
  }

  loaded(race: number): void {
    this.send({ t: 'loaded', race });
  }

  finish(race: number, ms: number): void {
    this.send({ t: 'fin', race, ms: Math.round(ms) });
  }

  /** Everything about rides. Nothing of it is worth anything later. */
  ride(kind: 'on' | 'want' | 'take' | 'step' | 'say' | 'rate' | 'off', more: object = {}): void {
    if (this.connected) this.send({ t: `ride-${kind}`, ...more });
  }

  /** Newest car state; dropped when the line is clogged, because the next one is better anyway. */
  sendState(frame: ArrayBuffer): void {
    if (this.connected && this.socket!.bufferedAmount < 1024) this.socket!.send(frame);
  }
}
