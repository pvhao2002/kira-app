import type { PerspectiveCamera } from 'three';
import { clamp } from '../sim/math';
import { locate, type Spot, type Track } from '../sim/track';

/** What the picture is about. */
interface Subject {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** The sample of the road it is at. */
  i: number;
}

const [CLOSEST, FARTHEST] = [2.2, 15];
/** Metres over the road at least, and from the houses. */
const [CLEAR, GAP] = [0.35, 0.5];

/** Somebody walks round a vehicle with a camera: never under the road, never into a house. */
export class Orbit {
  private turn = 0.62;
  private rise = 0.16;
  private reach = 5.6;
  private readonly spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };

  /** `wall`: metres from the middle of the road to the houses. */
  constructor(private readonly track: Track, private readonly wall: (i: number) => number, private readonly at: Readonly<Subject>) {}

  /** By so many pixels of the game. */
  drag(dx: number, dy: number): void {
    this.turn = (this.turn - dx * 0.007) % (Math.PI * 2);
    this.rise = clamp(this.rise + dy * 0.005, -0.08, 1.35);
  }

  /** Farther away by this factor. */
  zoom(factor: number): void {
    this.reach = clamp(this.reach * factor, CLOSEST, FARTHEST);
  }

  apply(camera: PerspectiveCamera): void {
    const { at, track, spot, wall, rise } = this;
    const yaw = at.yaw + this.turn;
    const aim = at.y + 0.85;
    const [sx, sz] = [Math.sin(yaw) * Math.cos(rise), Math.cos(yaw) * Math.cos(rise)];
    let { reach } = this;
    let [x, z] = [at.x, at.z];
    // A step closer until there is room to stand.
    for (;;) {
      x = at.x + sx * reach;
      z = at.z + sz * reach;
      locate(track, x, z, at.i, spot);
      if (Math.abs(spot.d) <= wall(spot.i) - GAP || reach < 0.6) break;
      reach *= 0.94;
    }
    camera.position.set(x, Math.max(spot.y + CLEAR, aim + Math.sin(rise) * reach), z);
    camera.fov = 45;
    camera.lookAt(at.x, aim, at.z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
