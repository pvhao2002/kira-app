import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Look } from '../shop/catalog';
import type { Events, Online } from './online';
import { RideLine, REDIAL, SILENCE } from './rides';

const LOOK: Look = [1, 2, 0, 0, 0, 0, 1];

/** Stands in for the socket: remembers what was said, and speaks when told to. */
class Wire {
  connected = false;
  t = 5000;
  said: object[] = [];
  states = 0;
  private fns: Record<string, ((e: never) => void)[]> = {};
  now = (): number => this.t;
  ride = (kind: string, more: object = {}): void => void this.said.push({ kind, ...more });
  sendState = (): void => void this.states++;
  on(type: string, fn: (e: never) => void): () => void {
    (this.fns[type] ??= []).push(fn);
    return () => void (this.fns[type] = this.fns[type].filter((f) => f !== fn));
  }
  tell<K extends keyof Events>(type: K, e: Partial<Events[K]> | Events[K]): void {
    if (type === 'status') this.connected = e === 'open';
    for (const fn of this.fns[type] ?? []) fn(e as never);
  }
  take(): object[] {
    return this.said.splice(0);
  }
}

const hear = { offer: vi.fn(), gone: vi.fn(), asked: vi.fn(), found: vi.fn(), step: vi.fn(), said: vi.fn(), rated: vi.fn(), lost: vi.fn(), state: vi.fn() };
const dial = vi.fn();
let wire: Wire;
let line: RideLine;

beforeEach(() => {
  vi.clearAllMocks();
  wire = new Wire();
  line = new RideLine(wire as unknown as Online, dial, 2, 4, hear);
});

const GO = { name: 'Mận', look: LOOK, startAt: 5000 };

describe('ride line', () => {
  it('dials, and puts the driver on the list once the line is open', () => {
    line.free();
    expect(dial).toHaveBeenCalledTimes(1);
    expect(wire.take()).toEqual([]);
    wire.tell('status', 'open');
    expect(wire.take()).toEqual([{ kind: 'on', map: 2, wheels: 4 }]);
    line.free();
    expect(wire.take()).toEqual([]);
  });

  it('takes the driver off the list for a ride with the computer, and puts them back on it', () => {
    wire.tell('status', 'open');
    line.free();
    wire.take();
    line.busy();
    line.busy();
    expect(wire.take()).toEqual([{ kind: 'off' }]);
    line.free();
    expect(wire.take()).toEqual([{ kind: 'on', map: 2, wheels: 4 }]);
  });

  it('orders a ride', () => {
    line.order(0, 3);
    wire.tell('status', 'open');
    expect(wire.take()).toEqual([{ kind: 'want', map: 2, wheels: 4, from: 0, to: 3 }]);
    wire.tell('ride-ask', {});
    expect(hear.asked).toHaveBeenCalled();
  });

  it('answers the offer that stands, and is together only once the service says so', () => {
    wire.tell('status', 'open');
    line.free();
    wire.take();
    wire.tell('ride-offer', { id: 7, name: 'Mận', look: LOOK, from: 0, to: 1 });
    expect(hear.offer).toHaveBeenCalledWith({ id: 7, name: 'Mận', look: LOOK, from: 0, to: 1 });
    line.take(true);
    expect(wire.take()).toEqual([{ kind: 'take', id: 7, yes: true }]);
    expect(line.real).toBe(false);
    wire.tell('ride-go', GO);
    expect(hear.found).toHaveBeenCalledWith('Mận', LOOK);
    expect(line.real).toBe(true);
    wire.t += 250;
    expect(line.clock).toBe(250);
  });

  it('forgets an offer that was withdrawn', () => {
    wire.tell('status', 'open');
    line.free();
    wire.take();
    wire.tell('ride-offer', { id: 7, name: 'Mận', look: LOOK, from: 0, to: 1 });
    wire.tell('ride-gone', { id: 6 });
    expect(hear.gone).not.toHaveBeenCalled();
    wire.tell('ride-gone', { id: 7 });
    expect(hear.gone).toHaveBeenCalledTimes(1);
    line.take(true);
    expect(wire.take()).toEqual([]);
  });

  it('speaks only to somebody who is there', () => {
    wire.tell('status', 'open');
    line.free();
    wire.take();
    line.step(1);
    line.say(3);
    expect(wire.take()).toEqual([]);
    wire.tell('ride-go', GO);
    line.step(1);
    line.say(3);
    expect(wire.take()).toEqual([{ kind: 'step', n: 1 }, { kind: 'say', n: 3 }]);
  });

  it('hears steps and words, and is done after the last step', () => {
    wire.tell('status', 'open');
    line.free();
    wire.tell('ride-go', GO);
    wire.tell('ride-step', { n: 1 });
    wire.tell('ride-say', { n: 8 });
    expect(hear.step).toHaveBeenCalledWith(1);
    expect(hear.said).toHaveBeenCalledWith(8);
    wire.tell('ride-step', { n: 4 });
    expect(line.real).toBe(false);
    wire.tell('ride-rate', { stars: 4 });
    expect(hear.rated).toHaveBeenCalledWith(4);
  });

  it('is done after its own last step, without a word that the other one has left', () => {
    wire.tell('status', 'open');
    line.free();
    wire.tell('ride-go', GO);
    line.step(4);
    expect(line.real).toBe(false);
    wire.tell('ride-end', {});
    wire.tell('status', 'closed');
    expect(hear.lost).not.toHaveBeenCalled();
  });

  it('tells once when the other one is gone: by word, by a dead line, by silence', () => {
    wire.tell('status', 'open');
    line.free();
    wire.tell('ride-go', GO);
    wire.tell('ride-end', {});
    wire.tell('ride-end', {});
    expect(hear.lost).toHaveBeenCalledTimes(1);
    line.free();
    wire.tell('ride-go', GO);
    wire.tell('status', 'closed');
    expect(hear.lost).toHaveBeenCalledTimes(2);
    wire.tell('status', 'open');
    line.order(0, 1);
    wire.tell('ride-go', GO);
    wire.take();
    line.tick(SILENCE - 1);
    expect(hear.lost).toHaveBeenCalledTimes(2);
    line.tick(2);
    expect(hear.lost).toHaveBeenCalledTimes(3);
    expect(wire.take()).toEqual([{ kind: 'off' }]);
  });

  it('does not wait for the passenger to say something', () => {
    wire.tell('status', 'open');
    line.free();
    wire.tell('ride-go', GO);
    line.tick(SILENCE * 3);
    expect(hear.lost).not.toHaveBeenCalled();
  });

  it('dials again now and then while the line is dead', () => {
    line.free();
    wire.tell('status', 'closed');
    expect(line.down).toBe(true);
    line.tick(REDIAL - 1);
    expect(dial).toHaveBeenCalledTimes(1);
    line.tick(2);
    expect(dial).toHaveBeenCalledTimes(2);
    wire.tell('status', 'open');
    expect(line.down).toBe(false);
    expect(wire.take()).toEqual([{ kind: 'on', map: 2, wheels: 4 }]);
  });

  it('takes an offer away when the line dies under it', () => {
    wire.tell('status', 'open');
    line.free();
    wire.tell('ride-offer', { id: 7, name: 'Mận', look: LOOK, from: 0, to: 1 });
    wire.tell('status', 'closed');
    expect(hear.gone).toHaveBeenCalledTimes(1);
  });

  it('hears nothing of a driver or a passenger who comes when nobody is wanted any more', () => {
    wire.tell('status', 'open');
    line.order(0, 1);
    line.busy();
    wire.tell('ride-go', GO);
    wire.tell('ride-offer', { id: 7, name: 'Mận', look: LOOK, from: 0, to: 1 });
    expect(hear.found).not.toHaveBeenCalled();
    expect(hear.offer).not.toHaveBeenCalled();
  });

  it('says goodbye, but not to a driver who still waits for stars', () => {
    wire.tell('status', 'open');
    line.order(0, 1);
    wire.take();
    line.close();
    expect(wire.take()).toEqual([{ kind: 'off' }]);
    wire.tell('ride-go', GO);
    expect(hear.found).not.toHaveBeenCalled();

    const done = new RideLine(wire as unknown as Online, dial, 2, 4, hear);
    done.order(0, 1);
    wire.tell('ride-go', GO);
    wire.tell('ride-step', { n: 4 });
    wire.take();
    done.close();
    expect(wire.take()).toEqual([]);
  });
});
