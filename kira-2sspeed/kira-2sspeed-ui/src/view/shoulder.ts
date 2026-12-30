import type { PerspectiveCamera } from 'three';
import { clamp, damp, wrapAngle } from '../sim/math';

/** Whom it follows. */
interface Subject {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
}

/** Metres from the eye to the shoulder: closest, farthest, at first. */
const [CLOSEST, FARTHEST, USUAL] = [1.5, 8, 3.1];
/** Height of what it looks at, metres to the right of it, and over the ground at least. */
const [HIGH, ASIDE, CLEAR] = [1.5, 0.42, 0.22];
const STEP = 0.2;
/** Seconds after the player has looked around until it turns by itself again. */
const PATIENCE = 1.4;

/** Goes behind somebody on foot, a little to the right of them. The player turns it; along a street it follows by itself. */
export class Shoulder {
  yaw = 0;
  private rise = 0.1;
  private reach = USUAL;
  /** How far away it really is: less with a house behind it. */
  private now = USUAL;
  private x = 0;
  private y = 0;
  private z = 0;
  private left = 9;

  /** `over`: height of the ground at a spot, null inside of a house. */
  constructor(private readonly over: (x: number, z: number) => number | null) {}

  snap(yaw: number): void {
    this.yaw = yaw;
    this.rise = 0.1;
    this.left = 9;
    this.now = this.reach;
    this.y = Infinity;
  }

  /** By so many pixels of the game. */
  turn(dx: number, dy: number): void {
    this.yaw = wrapAngle(this.yaw - dx * 0.0055);
    this.rise = clamp(this.rise + dy * 0.004, -0.42, 1.15);
    this.left = 0;
  }

  /** Farther away by this factor. */
  zoom(factor: number): void {
    this.reach = clamp(this.reach * factor, CLOSEST, FARTHEST);
  }

  update(dt: number, camera: PerspectiveCamera, me: Readonly<Subject>): void {
    const { over } = this;
    this.left += dt;
    if (this.left > PATIENCE && me.speed > 0.4) {
      // Whoever comes towards it is not run after.
      this.yaw = wrapAngle(this.yaw + Math.sin(wrapAngle(me.yaw - this.yaw)) * damp(0.5 + me.speed * 0.28, dt));
      this.rise += (0.1 - this.rise) * damp(0.35, dt);
    }
    const jump = !Number.isFinite(this.y);
    const soft = jump ? 1 : damp(16, dt);
    this.x += (me.x - this.x) * soft;
    this.y = jump ? me.y : this.y + (me.y - this.y) * damp(10, dt);
    this.z += (me.z - this.z) * soft;

    const [sin, cos, flat] = [Math.sin(this.yaw), Math.cos(this.yaw), Math.cos(this.rise)];
    // Closer than usual it looks past the head rather than at its back.
    const aside = ASIDE * clamp(this.now / 2, 0.4, 1);
    let ax = this.x - cos * aside;
    let az = this.z + sin * aside;
    if (over(ax, az) === null) [ax, az] = [this.x, this.z];
    const aim = this.y + HIGH;
    let free = 0.4;
    let ground = me.y;
    while (free < this.reach) {
      const far = Math.min(this.reach, free + STEP);
      const g = over(ax - sin * flat * far, az - cos * flat * far);
      if (g === null) break;
      free = far;
      ground = g;
    }
    this.now = free < this.now ? free : this.now + (free - this.now) * damp(2.5, dt);
    const { now } = this;
    camera.position.set(ax - sin * flat * now, Math.max(aim + Math.sin(this.rise) * now, ground + CLEAR), az - cos * flat * now);
    camera.fov = 52;
    camera.lookAt(ax + sin * 4, aim - Math.tan(this.rise) * 4, az + cos * 4);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
