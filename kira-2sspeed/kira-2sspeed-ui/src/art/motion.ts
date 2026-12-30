import { columns, type Pack } from './unpack';

export type Act = 'idle' | 'cool' | 'ready' | 'dance' | 'walk' | 'run' | 'leap' | 'wave' | 'bench';

export interface PeopleHead {
  joints: number;
  /** Frames per second of the clips, beats per minute of the dance. */
  fps: number;
  bpm: number;
  /** Name and number of frames. */
  clips: [Act, number][];
  /** The middle of the left eye in the pose the figure was modelled in, and the turn of its lid that 255 stands for, in radians. */
  eye: [x: number, y: number, z: number];
  lid: number;
}

/** More of what somebody can do: name, frames, frames a second, metres the feet go in one round. */
export interface WalkHead {
  joints: number;
  clips: [Act, number, number, number][];
}

/** Numbers per joint: a quaternion and metres. */
const SIZE = 7;

/** The movements of one figure. A pose is `joints` times quaternion and shift, from the pose the figure was modelled in. */
export class Motion {
  readonly joints: number;
  private readonly clips = new Map<Act, { frames: number; fps: number; metres: number; data: Int16Array }>();

  constructor({ head, tables }: Pack<PeopleHead>) {
    this.joints = head.joints;
    for (const [name, frames] of head.clips) this.clips.set(name, { frames, fps: head.fps, metres: 0, data: columns(tables[name], frames) });
  }

  extend({ head, tables }: Pack<WalkHead>): void {
    for (const [name, frames, fps, metres] of head.clips) this.clips.set(name, { frames, fps, metres, data: columns(tables[name], frames) });
  }

  /** Metres until the same foot comes down again; 0 for what is done on the spot. */
  stride(act: Act): number {
    return this.clips.get(act)?.metres ?? 0;
  }

  pose(): Float32Array {
    return new Float32Array(this.joints * SIZE);
  }

  /** Seconds until the movement begins again. */
  length(act: Act): number {
    const { frames, fps } = this.clips.get(act)!;
    return frames / fps;
  }

  sample(act: Act, seconds: number, out: Float32Array): void {
    const { frames, fps, data } = this.clips.get(act)!;
    const f = (((seconds * fps) % frames) + frames) % frames;
    const i = Math.floor(f);
    const q = f - i;
    const row = this.joints * SIZE;
    const a = i * row;
    const b = ((i + 1) % frames) * row;
    for (let j = 0; j < row; j += SIZE) {
      // The same turn has two quaternions; take the nearer one.
      const near = data[a + j] * data[b + j] + data[a + j + 1] * data[b + j + 1] + data[a + j + 2] * data[b + j + 2] + data[a + j + 3] * data[b + j + 3] < 0 ? -1 : 1;
      for (let k = 0; k < 4; k++) out[j + k] = (data[a + j + k] * (1 - q) + data[b + j + k] * q * near) / 32767;
      for (let k = 4; k < SIZE; k++) out[j + k] = (data[a + j + k] * (1 - q) + data[b + j + k] * q) / 8192;
      unit(out, j);
    }
  }
}

function unit(p: Float32Array, j: number): void {
  const l = Math.hypot(p[j], p[j + 1], p[j + 2], p[j + 3]) || 1;
  for (let k = 0; k < 4; k++) p[j + k] /= l;
}

/** Moves pose `to` back towards `from`: `share` 1 is all `from`. */
export function crossFade(to: Float32Array, from: Float32Array, share: number): void {
  if (share <= 0) return;
  for (let j = 0; j < to.length; j += SIZE) {
    const near = to[j] * from[j] + to[j + 1] * from[j + 1] + to[j + 2] * from[j + 2] + to[j + 3] * from[j + 3] < 0 ? -1 : 1;
    for (let k = 0; k < 4; k++) to[j + k] += (from[j + k] * near - to[j + k]) * share;
    for (let k = 4; k < SIZE; k++) to[j + k] += (from[j + k] - to[j + k]) * share;
    unit(to, j);
  }
}

/** Joints in the middle of the body; after them left and right take turns (`JOINTS` in `art/dancers.py`). */
const MIDDLE = 8;

/** Turns a pose into its mirror image: what the left arm did the right one does. */
export function mirror(p: Float32Array): void {
  for (let j = 0; j < p.length; j += SIZE) {
    p[j + 1] = -p[j + 1];
    p[j + 2] = -p[j + 2];
    p[j + 4] = -p[j + 4];
  }
  for (let j = MIDDLE * SIZE; j < p.length; j += 2 * SIZE) {
    for (let k = j; k < j + SIZE; k++) {
      const left = p[k];
      p[k] = p[k + SIZE];
      p[k + SIZE] = left;
    }
  }
}

/** Column-major 4 x 4 matrix of joint `n`, for the graphics card. */
export function toMatrix(p: Float32Array, n: number, e: number[]): void {
  const j = n * SIZE;
  const [x, y, z, w] = [p[j], p[j + 1], p[j + 2], p[j + 3]];
  e[0] = 1 - 2 * (y * y + z * z);
  e[1] = 2 * (x * y + z * w);
  e[2] = 2 * (x * z - y * w);
  e[4] = 2 * (x * y - z * w);
  e[5] = 1 - 2 * (x * x + z * z);
  e[6] = 2 * (y * z + x * w);
  e[8] = 2 * (x * z + y * w);
  e[9] = 2 * (y * z - x * w);
  e[10] = 1 - 2 * (x * x + y * y);
  e[12] = p[j + 4];
  e[13] = p[j + 5];
  e[14] = p[j + 6];
}
