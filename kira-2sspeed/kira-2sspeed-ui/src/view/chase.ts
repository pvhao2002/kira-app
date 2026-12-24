import type { PerspectiveCamera } from 'three';
import type { Pose } from '../sim/car';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../sim/math';

const DEG = 180 / Math.PI;

/** Follows a car from behind: calm on the straights, a bit late in a drift so the slide can be seen. */
export class ChaseCamera {
  private yaw = 0;
  private y = 0;
  private fov = 62;
  private kick = 0;
  private time = 0;

  /** `calm`: no shaking, for people who asked their device for less motion. */
  constructor(readonly camera: PerspectiveCamera, private readonly calm = false) {}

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
    const slip = wrapAngle(p.yaw - p.dir);
    const want = p.speed > 2 ? p.dir + slip * 0.42 : p.yaw;
    this.yaw += wrapAngle(want - this.yaw) * damp(p.drifting ? 5.5 : 8, dt);
    this.y += (p.y - this.y) * damp(p.airborne ? 5 : 13, dt);

    const e = smoothstep(0, 1, intro);
    const yaw = this.yaw + (1 - e) * 2.7;
    const back = lerp(5.6, 6.9 + speed * 0.9 + boost * 0.7, e);
    const up = lerp(1.5, 2.95, e);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);

    this.kick = Math.max(0, this.kick - dt * 2.6);
    const tremble = this.calm ? 0 : this.kick * 0.28 + boost * 0.022 * speed;
    const jx = Math.sin(this.time * 61) * tremble;
    const jy = Math.sin(this.time * 47 + 1.3) * tremble;

    const { camera } = this;
    const portrait = camera.aspect < 1;
    camera.position.set(p.x - sin * back + cos * jx, Math.max(p.road + 1, this.y + up + (portrait ? 0.7 : 0) + jy), p.z - cos * back - sin * jx);
    const ahead = lerp(0, 5.5, e);
    camera.lookAt(p.x + sin * ahead, this.y + lerp(0.7, 1.15, e) + jy * 0.5, p.z + cos * ahead);

    this.fov += (60 + speed * 11 + boost * 9 - this.fov) * damp(4, dt);
    // On a narrow screen keep enough of the road in view sideways.
    const least = 2 * Math.atan(Math.tan((portrait ? 27 : 24) / DEG) / camera.aspect) * DEG;
    const fov = clamp(Math.max(this.fov, least), 40, 96);
    if (Math.abs(fov - camera.fov) > 0.02) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}
