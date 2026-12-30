import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { Shoulder } from './shoulder';

const me = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
const settle = (s: Shoulder, camera: PerspectiveCamera, at = me, seconds = 3): void => {
  for (let n = 0; n < seconds * 60; n++) s.update(1 / 60, camera, at);
};

describe('camera over the shoulder', () => {
  it('stands behind and looks the way one goes', () => {
    const camera = new PerspectiveCamera();
    const s = new Shoulder(() => 0);
    s.snap(0);
    settle(s, camera);
    expect(camera.position.z).toBeLessThan(-2);
    expect(camera.position.y).toBeGreaterThan(1);
    const look = camera.getWorldDirection(camera.position.clone());
    expect(look.z).toBeGreaterThan(0.9);
  });

  it('comes closer instead of going into a house', () => {
    const camera = new PerspectiveCamera();
    const s = new Shoulder((_, z) => (z < -1.2 ? null : 0));
    s.snap(0);
    settle(s, camera);
    expect(camera.position.z).toBeGreaterThan(-1.3);
  });

  it('never goes under the ground', () => {
    const camera = new PerspectiveCamera();
    const s = new Shoulder((_, z) => (z < -1 ? 2 : 0));
    s.snap(0);
    s.turn(0, -4000);
    settle(s, camera);
    expect(camera.position.y).toBeGreaterThan(camera.position.z < -1 ? 2.15 : 0.15);
  });

  it('follows by itself, but not while one looks around, and never flips', () => {
    const camera = new PerspectiveCamera();
    const s = new Shoulder(() => 0);
    s.snap(0);
    settle(s, camera, { ...me, yaw: 1, speed: 1.4 }, 6);
    expect(s.yaw).toBeGreaterThan(0.5);
    s.snap(0);
    s.turn(-100, 0);
    const { yaw } = s;
    settle(s, camera, { ...me, yaw: 1, speed: 1.4 }, 0.8);
    expect(s.yaw).toBeCloseTo(yaw, 3);
    s.snap(0);
    settle(s, camera, { ...me, yaw: Math.PI, speed: 1.4 }, 4);
    expect(Math.abs(s.yaw)).toBeLessThan(0.2);
  });
});
