import { beforeEach, describe, expect, it } from 'vitest';
import { Online, type Timers } from './online';

class FakeTimers implements Timers {
  t = 1000;
  private jobs: { at: number; id: number; fn: () => void }[] = [];
  private ids = 0;
  now = (): number => this.t;
  set = (fn: () => void, ms: number): number => {
    this.jobs.push({ at: this.t + ms, id: ++this.ids, fn });
    return this.ids;
  };
  clear = (id: number): void => {
    this.jobs = this.jobs.filter((j) => j.id !== id);
  };
  pass(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      this.jobs.sort((a, b) => a.at - b.at);
      if (!this.jobs.length || this.jobs[0].at > end) break;
      const job = this.jobs.shift()!;
      this.t = job.at;
      job.fn();
    }
    this.t = end;
  }
}

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  bufferedAmount = 0;
  binaryType = '';
  sent: Record<string, unknown>[] = [];
  binary = 0;
  onopen: (() => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: unknown): void {
    if (typeof data === 'string') this.sent.push(JSON.parse(data));
    else this.binary++;
  }
  close(): void {
    this.drop(1000);
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  drop(code = 1006, reason = ''): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
  hear(message: object): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  said(type: string): Record<string, unknown>[] {
    return this.sent.filter((m) => m.t === type);
  }
}

describe('Online', () => {
  let timers: FakeTimers;
  let online: Online;
  const socket = (): FakeSocket => FakeSocket.all[FakeSocket.all.length - 1];
  const joined = { t: 'joined', room: 'ABCDE', slot: 2, key: 'secret' };

  beforeEach(() => {
    FakeSocket.all = [];
    timers = new FakeTimers();
    online = new Online('ws://test/ws', (url) => new FakeSocket(url) as unknown as WebSocket, timers);
    online.connect('Hào', [1, 0, 0, 0, 0, 0, 1]);
  });

  it('introduces itself before anything else, also for requests made while connecting', () => {
    online.create(3, 2, 'knock', true, 3);
    expect(socket().sent).toEqual([]);
    socket().open();
    expect(socket().sent[0]).toEqual({ t: 'hello', name: 'Hào', look: [1, 0, 0, 0, 0, 0, 1] });
    expect(socket().sent[1]).toEqual({ t: 'create', map: 3, laps: 2, mode: 'knock', rain: true, cup: 3 });
  });

  it('takes the server clock from the fastest of the last pings', () => {
    socket().open();
    timers.pass(1000); // the quick ones at the start stay unanswered
    /** The next ping is answered after `rtt` ms, of which `up` were spent on the way there. */
    const answer = (rtt: number, up: number): void => {
      const before = socket().said('ping').length;
      while (socket().said('ping').length === before) timers.pass(1);
      const c = socket().said('ping').at(-1)!.c as number;
      timers.pass(rtt);
      socket().hear({ t: 'pong', c, s: 500_000 + c + up });
    };
    answer(40, 20);
    expect(online.now() - timers.now()).toBeCloseTo(500_000, 5);
    answer(400, 390); // lopsided: would put the clock 190 ms off
    expect(online.now() - timers.now()).toBeCloseTo(500_000, 5);
    expect(online.rtt).toBeLessThan(100);
  });

  it('passes on what is said about rides, and says nothing of them into a dead line', () => {
    const offers: unknown[] = [];
    online.on('ride-offer', (e) => offers.push(e));
    online.ride('on', { map: 1, wheels: 2 });
    socket().open();
    expect(socket().said('ride-on')).toEqual([]);
    online.ride('on', { map: 1, wheels: 2 });
    expect(socket().sent.at(-1)).toEqual({ t: 'ride-on', map: 1, wheels: 2 });
    socket().hear({ t: 'ride-offer', id: 3 });
    expect(offers).toEqual([{ t: 'ride-offer', id: 3 }]);
  });

  it('hands messages to whoever listens and survives nonsense', () => {
    const rooms: unknown[] = [];
    online.on('room', (r) => rooms.push(r.code));
    socket().open();
    socket().onmessage?.({ data: '{' });
    socket().onmessage?.({ data: 'null' });
    socket().hear({ t: 'from-the-future' });
    socket().hear({ t: 'room', code: 'ABCDE' });
    expect(rooms).toEqual(['ABCDE']);
  });

  it('comes back to its seat after 0.5, 1, 2 and 4 seconds', () => {
    const states: string[] = [];
    online.on('status', (s) => states.push(s));
    socket().open();
    socket().hear(joined);
    socket().drop();
    expect(states.at(-1)).toBe('retrying');
    for (const wait of [500, 1000, 2000, 4000]) {
      const before = FakeSocket.all.length;
      timers.pass(wait - 1);
      expect(FakeSocket.all).toHaveLength(before);
      timers.pass(1);
      expect(FakeSocket.all).toHaveLength(before + 1);
      if (wait < 4000) socket().drop();
    }
    socket().open();
    expect(socket().sent.slice(0, 2)).toEqual([
      { t: 'hello', name: 'Hào', look: [1, 0, 0, 0, 0, 0, 1] },
      { t: 'back', room: 'ABCDE', key: 'secret' },
    ]);
    expect(states.at(-1)).toBe('open');
  });

  it('gives the seat up when the server no longer has it', () => {
    const left: string[] = [];
    online.on('left', (m) => left.push(m.reason));
    socket().open();
    socket().hear(joined);
    socket().drop();
    timers.pass(500);
    socket().open();
    socket().hear({ t: 'err', code: 'gone' });
    expect(left).toEqual(['gone']);
    const sockets = FakeSocket.all.length;
    socket().drop();
    timers.pass(60_000);
    expect(FakeSocket.all).toHaveLength(sockets);
  });

  it('gives up after two minutes, when the seat is gone anyway', () => {
    const left: string[] = [];
    online.on('left', (m) => left.push(m.reason));
    socket().open();
    socket().hear(joined);
    socket().drop();
    for (let i = 0; i < 60; i++) {
      timers.pass(4000);
      socket().drop();
    }
    expect(left).toEqual(['gone']);
    const sockets = FakeSocket.all.length;
    timers.pass(60_000);
    expect(FakeSocket.all).toHaveLength(sockets);
  });

  it('does not come back after leaving, or when another tab took over', () => {
    socket().open();
    socket().hear(joined);
    online.leave();
    expect(socket().said('leave')).toHaveLength(1);
    socket().drop();
    timers.pass(60_000);
    expect(FakeSocket.all).toHaveLength(1);

    online.connect('Hào', [0, 0, 0, 0, 0, 0, 0]);
    socket().open();
    socket().hear(joined);
    const left: string[] = [];
    online.on('left', (m) => left.push(m.reason));
    socket().drop(4000, 'replaced');
    timers.pass(60_000);
    expect(FakeSocket.all).toHaveLength(2);
    expect(left).toEqual(['replaced']);
  });

  it('notices a connection that died without saying so', () => {
    socket().open();
    socket().hear(joined);
    timers.pass(11_000); // pings unanswered
    expect(FakeSocket.all.length).toBeGreaterThan(1);
  });

  it('tries at once when the phone wakes up', () => {
    socket().open();
    socket().hear(joined);
    socket().drop();
    timers.pass(500);
    socket().drop();
    const before = FakeSocket.all.length;
    online.wake();
    expect(FakeSocket.all).toHaveLength(before + 1);
    online.wake();
    expect(FakeSocket.all).toHaveLength(before + 1); // already trying
  });

  it('skips car states while the line is clogged', () => {
    socket().open();
    online.sendState(new ArrayBuffer(36));
    expect(socket().binary).toBe(1);
    socket().bufferedAmount = 5000;
    online.sendState(new ArrayBuffer(36));
    expect(socket().binary).toBe(1);
  });

  it('says so when the server cannot be reached at all', () => {
    const states: string[] = [];
    online.on('status', (s) => states.push(s));
    socket().drop();
    expect(states).toEqual(['closed']);
    timers.pass(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('carries what is thrown and who is out, and throws nothing into a dead line', () => {
    online.connect('Hào', [0, 0, 0, 0, 0, 0, 0]);
    socket().open();
    const heard: unknown[] = [];
    online.on('use', (e) => heard.push(e));
    online.on('out', (e) => heard.push(e));
    online.use(4, 2, -1, 120.5, 1.25);
    expect(socket().said('use')).toEqual([{ t: 'use', race: 4, item: 2, to: -1, s: 120.5, d: 1.25 }]);
    socket().hear({ t: 'use', race: 4, slot: 1, item: 1, to: -1, s: 3, d: 0 });
    socket().hear({ t: 'out', race: 4, slot: 1, ms: 9000 });
    expect(heard).toMatchObject([{ slot: 1, item: 1 }, { slot: 1, ms: 9000 }]);
    socket().drop();
    online.use(4, 2, -1, 0, 0);
    expect(socket().said('use')).toHaveLength(1);
  });

  it('carries faces both ways, and does not save them up for later', () => {
    const seen: unknown[] = [];
    online.on('emote', (e) => seen.push(e));
    online.emote(2);
    socket().open();
    expect(socket().said('emote')).toEqual([]);
    online.emote(3);
    expect(socket().said('emote')).toEqual([{ t: 'emote', n: 3 }]);
    socket().hear({ t: 'emote', slot: 4, n: 6 });
    expect(seen).toEqual([{ t: 'emote', slot: 4, n: 6 }]);
  });

  it('carries the calls of those who talk, and none into a dead line', () => {
    const heard: unknown[] = [];
    online.on('ice', (e) => heard.push(e));
    online.on('signal', (e) => heard.push(e));
    online.voice(true);
    socket().open();
    expect(socket().said('voice')).toEqual([]);
    online.voice(true);
    online.signal(2, 'offer', 'v=0');
    expect(socket().said('voice')).toEqual([{ t: 'voice', on: true }]);
    expect(socket().said('signal')).toEqual([{ t: 'signal', to: 2, kind: 'offer', sdp: 'v=0' }]);
    socket().hear({ t: 'ice', servers: [] });
    socket().hear({ t: 'signal', from: 2, kind: 'answer', sdp: 'v=1' });
    expect(heard).toMatchObject([{ servers: [] }, { from: 2, kind: 'answer', sdp: 'v=1' }]);
  });
});
