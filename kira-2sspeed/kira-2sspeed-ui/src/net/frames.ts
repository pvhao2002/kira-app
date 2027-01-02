import type { Pose } from '../sim/car';
import { clamp } from '../sim/math';

/** Binary car states; the layout is in docs/protocol.md. */
export const STATE_BYTES = 36;
const HEADER_BYTES = 4;
const STATE = 1;
const SNAPSHOT = 2;

export const FLAG = { DRIFT: 1, LEFT: 2, NITRO: 4, BOOST: 8, AIR: 16, HORN: 32 } as const;

export interface CarState {
  slot: number;
  flags: number;
  /** -1 right … 1 left. */
  steer: number;
  raceMs: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  progress: number;
}

export const flagsOf = (car: Pose): number =>
  (car.drifting ? FLAG.DRIFT : 0) | (car.drifting && car.driftSide > 0 ? FLAG.LEFT : 0) |
  (car.nitroT > 0 ? FLAG.NITRO : 0) | (car.boostT > 0 ? FLAG.BOOST : 0) | (car.airborne ? FLAG.AIR : 0) |
  ((car.horn ?? 0) > 0 ? FLAG.HORN : 0);

/** Writes into the caller's buffer: this runs 20 times a second. */
export function encodeState(view: DataView, car: Pose & { progress: number }, raceMs: number): void {
  view.setUint8(0, STATE);
  view.setUint8(1, flagsOf(car));
  view.setInt8(2, Math.round(clamp(car.steer, -1, 1) * 100));
  view.setUint8(3, 0);
  view.setFloat32(4, raceMs, true);
  view.setFloat32(8, car.x, true);
  view.setFloat32(12, car.y, true);
  view.setFloat32(16, car.z, true);
  view.setFloat32(20, Math.sin(car.dir) * car.speed, true);
  view.setFloat32(24, Math.cos(car.dir) * car.speed, true);
  view.setFloat32(28, car.yaw, true);
  view.setFloat32(32, car.progress, true);
}

const state: CarState = { slot: 0, flags: 0, steer: 0, raceMs: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, yaw: 0, progress: 0 };

/** Calls `visit` for every car. The object is reused: copy what you keep. */
export function readSnapshot(buffer: ArrayBuffer, visit: (state: Readonly<CarState>) => void): void {
  if (buffer.byteLength < HEADER_BYTES) return;
  const view = new DataView(buffer);
  const count = view.getUint8(1);
  if (view.getUint8(0) !== SNAPSHOT || buffer.byteLength < HEADER_BYTES + count * STATE_BYTES) return;
  for (let i = 0; i < count; i++) {
    const at = HEADER_BYTES + i * STATE_BYTES;
    state.slot = view.getUint8(at);
    state.flags = view.getUint8(at + 1);
    state.steer = view.getInt8(at + 2) / 100;
    state.raceMs = view.getFloat32(at + 4, true);
    state.x = view.getFloat32(at + 8, true);
    state.y = view.getFloat32(at + 12, true);
    state.z = view.getFloat32(at + 16, true);
    state.vx = view.getFloat32(at + 20, true);
    state.vz = view.getFloat32(at + 24, true);
    state.yaw = view.getFloat32(at + 28, true);
    state.progress = view.getFloat32(at + 32, true);
    visit(state);
  }
}
