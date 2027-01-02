import type { PerspectiveCamera } from 'three';
import type { Pose } from '../sim/car';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../sim/math';

const DEG = 180 / Math.PI;

/** Where the camera can be: times as far back and as high as usual; null for the front of the vehicle, where nothing of it is seen. */
export const VIEWS: readonly { name: string; far: readonly [back: number, up: number] | null }[] = [
  { name: 'Gần', far: [1, 1] }, { name: 'Xa', far: [1.6, 1.5] }, { name: 'Trước mũi xe', far: null },
];

/** Follows a car from behind: calm on the straights, a bit late in a drift so the slide can be seen. */
export class ChaseCamera {
  private yaw = 0;
  private y = 0;
  private fov = 62;
  private kick = 0;
  private time = 0;
  /** Whoever is only taken along may look around: radians to the left. */
  swing = 0;
  /** One of `VIEWS`. */
  view = 0;
  /** Looking back. */
  behind = false;
  private slope = 0;

  /** `calm`: no shaking, for people who asked their device for less motion. `near`: a scooter is smaller than a car. */
  constructor(readonly camera: PerspectiveCamera, private readonly calm = false, private readonly near = false) {}

  snap(p: Pose): void {
    this.yaw = p.yaw;
    this.y = p.y;
    this.kick = 0;
  }

  /** A bump: hitting a wall, landing. */
  shake(strength: number): void {
    this.kick = Math.min(1, Math.max(this.kick, strength));
  }

  /** `intro` runs from 0 (in front of the car) to 1 (behind it) before the start. */
  update(dt: number, p: Pose, intro = 1): void {
    this.time += dt;
    const boost = p.nitroT > 0 ? 1 : p.boostT > 0 ? 0.55 : 0;
    const speed = clamp(p.speed / 50, 0, 1.3);
    // Turned round by a blow it goes on the same way.
    const slip = p.spinT ? 0 : wrapAngle(p.yaw - p.dir);
    const want = p.speed > 2 ? p.dir + slip * 0.34 : p.yaw;
    this.yaw += wrapAngle(want - this.yaw) * damp(p.drifting ? 6.5 : 8, dt);
    this.y += (p.y - this.y) * damp(p.airborne ? 5 : 13, dt);

    const e = smoothstep(0, 1, intro);
    const { near, behind } = this;
    const far = VIEWS[this.view].far ?? VIEWS[0].far!;
    const nose = intro === 1 && !VIEWS[this.view].far;
    const yaw = nose ? p.yaw + (behind ? Math.PI : 0) : this.yaw + (1 - e) * 2.7 + this.swing + (behind ? Math.PI : 0);
    const back = lerp(near ? 3.6 : 6.2, (near ? 4.2 : 6.7) * far[0] + speed * 0.6 + boost * 0.6, e);
    const up = lerp(near ? 1.35 : 1.5, (near ? 2.35 : 2.8) * far[1], e);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);

    this.kick = Math.max(0, this.kick - dt * 2.6);
    const tremble = this.calm ? 0 : this.kick * 0.28 + boost * 0.022 * speed;
    const jx = Math.sin(this.time * 61) * tremble;
    const jy = Math.sin(this.time * 47 + 1.3) * tremble;

    const { camera } = this;
    const portrait = camera.aspect < 1;
    if (nose) {
      // From the lamps, or from the tail light: the road comes up or falls away as the vehicle goes.
      this.slope += ((p.airborne || p.speed < 2 ? 0 : p.vy / p.speed) - this.slope) * damp(6, dt);
      const on = (near ? 0.95 : 2) + (behind ? 0.2 : 0);
      const high = near ? 1.15 : 0.95;
      camera.position.set(p.x + sin * on + cos * jx, p.y + high + jy * 0.5, p.z + cos * on - sin * jx);
      camera.lookAt(p.x + sin * 20, p.y + high - 0.5 + (behind ? -1 : 1) * this.slope * 20, p.z + cos * 20);
    } else this.follow(p, sin, cos, back, up, jx, jy, e, portrait);

    this.fov += (59 + speed * 9 + boost * 8 - this.fov) * damp(4, dt);
    // On a narrow screen keep enough of the road in view sideways.
    const least = 2 * Math.atan(Math.tan((portrait ? 27 : 24) / DEG) / camera.aspect) * DEG;
    const fov = clamp(Math.max(this.fov, least), 40, 96);
    if (Math.abs(fov - camera.fov) > 0.02) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  private follow(p: Pose, sin: number, cos: number, back: number, up: number, jx: number, jy: number, e: number, portrait: boolean): void {
    const { camera, near } = this;
    camera.position.set(p.x - sin * back + cos * jx, Math.max(p.road + 1, this.y + up + (portrait ? 0.7 : 0) + jy), p.z - cos * back - sin * jx);
    const ahead = lerp(0, 5.5, e);
    camera.lookAt(p.x + sin * ahead, this.y + lerp(near ? 0.95 : 0.7, near ? 1.25 : 1.1, e) + jy * 0.5, p.z + cos * ahead);
  }
}
