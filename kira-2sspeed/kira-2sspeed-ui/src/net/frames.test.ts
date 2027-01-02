import { describe, expect, it } from 'vitest';
import type { Pose } from '../sim/car';
import { encodeState, FLAG, readSnapshot, STATE_BYTES, type CarState } from './frames';

/** The same bytes are read by the service: see `FramesTest.java`. */
const SAMPLE = '0103ce0000401c460000c03f000020410000c8c2000020c1000020420000003f0000a03f';

const pose = (over: Partial<Pose> = {}): Pose & { progress: number } => ({
  x: 1.5, y: 10, z: -100, yaw: 0.5, dir: Math.atan2(-10, 40), speed: Math.hypot(10, 40), steer: -0.5, vy: 0,
  airborne: false, drifting: true, driftSide: 1, nitroT: 0, boostT: 0, road: 10, progress: 1.25, ...over,
});
const hex = (v: DataView): string => [...new Uint8Array(v.buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

function snapshot(states: { slot: number; view: DataView }[]): ArrayBuffer {
  const out = new Uint8Array(4 + states.length * STATE_BYTES);
  out.set([2, states.length]);
  states.forEach(({ slot, view }, i) => {
    out.set(new Uint8Array(view.buffer), 4 + i * STATE_BYTES);
    out[4 + i * STATE_BYTES] = slot;
  });
  return out.buffer;
}

describe('frames', () => {
  it('writes what the service reads', () => {
    const view = new DataView(new ArrayBuffer(STATE_BYTES));
    encodeState(view, pose(), 10_000);
    expect(hex(view)).toBe(SAMPLE);
  });

  it('reads back every car of a snapshot', () => {
    const a = new DataView(new ArrayBuffer(STATE_BYTES));
    const b = new DataView(new ArrayBuffer(STATE_BYTES));
    encodeState(a, pose(), 10_000);
    encodeState(b, pose({ x: 7, drifting: false, nitroT: 1, boostT: 1, airborne: true, steer: 1 }), 10_050);
    const seen: CarState[] = [];
    readSnapshot(snapshot([{ slot: 3, view: a }, { slot: 7, view: b }]), (s) => seen.push({ ...s }));
    expect(seen.map((s) => s.slot)).toEqual([3, 7]);
    expect(seen[0]).toMatchObject({ flags: FLAG.DRIFT | FLAG.LEFT, raceMs: 10_000, x: 1.5, y: 10, z: -100, yaw: 0.5, progress: 1.25 });
    expect(seen[0].vx).toBeCloseTo(-10);
    expect(seen[0].steer).toBeCloseTo(-0.5);
    expect(seen[1]).toMatchObject({ flags: FLAG.NITRO | FLAG.BOOST | FLAG.AIR, x: 7, steer: 1 });
  });

  it('tells who sounds the horn', () => {
    const view = new DataView(new ArrayBuffer(STATE_BYTES));
    encodeState(view, pose({ horn: 0.1 }), 0);
    let flags = 0;
    readSnapshot(snapshot([{ slot: 1, view }]), (s) => (flags = s.flags));
    expect(flags & FLAG.HORN).toBe(32);
  });

  it('ignores a cut-off or foreign frame', () => {
    const view = new DataView(new ArrayBuffer(STATE_BYTES));
    encodeState(view, pose(), 0);
    const whole = snapshot([{ slot: 1, view }]);
    const seen: number[] = [];
    readSnapshot(whole.slice(0, 20), (s) => seen.push(s.slot));
    readSnapshot(new ArrayBuffer(0), (s) => seen.push(s.slot));
    readSnapshot(new Uint8Array([9, 1, 0, 0]).buffer, (s) => seen.push(s.slot));
    expect(seen).toEqual([]);
  });
});
