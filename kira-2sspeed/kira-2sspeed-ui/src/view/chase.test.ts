import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Pose } from '../sim/car';
import { ChaseCamera, VIEWS } from './chase';

const pose = (): Pose => ({ x: 10, y: 0, z: 20, yaw: 0, dir: 0, speed: 20, steer: 0, vy: 0, airborne: false, drifting: false, driftSide: 1, nitroT: 0, boostT: 0, road: 0 });
/** Where the camera is, seen from the vehicle, and which way it looks. */
function seen(view: number, set: (c: ChaseCamera) => void = () => {}, intro = 1) {
  const camera = new PerspectiveCamera(60, 1.8);
  const chase = new ChaseCamera(camera);
  chase.view = view;
  set(chase);
  const p = pose();
  chase.snap(p);
  for (let k = 0; k < 120; k++) chase.update(1 / 60, p, intro);
  return { on: camera.position.z - p.z, up: camera.position.y, look: camera.getWorldDirection(new Vector3()).z };
}

describe('the views of the road', () => {
  it('are near, far and from the front of the vehicle', () => {
    expect(VIEWS.map((v) => v.name)).toEqual(['Gần', 'Xa', 'Trước mũi xe']);
    const [near, far, nose] = VIEWS.map((_, n) => seen(n));
    expect(near.on).toBeLessThan(-5);
    expect(far.on).toBeLessThan(near.on - 2);
    expect(far.up).toBeGreaterThan(near.up);
    expect(nose.on).toBeGreaterThan(0.5);
    expect(nose.up).toBeLessThan(1.5);
    for (const v of [near, far, nose]) expect(v.look).toBeGreaterThan(0.8);
  });

  it('can be turned round for as long as somebody looks back', () => {
    for (const n of VIEWS.keys()) expect(seen(n, (c) => (c.behind = true)).look, VIEWS[n].name).toBeLessThan(-0.8);
  });

  it('leave the beginning and the end of a race as they are', () => {
    expect(seen(2, () => {}, 0)).toEqual(seen(0, () => {}, 0));
  });
});
