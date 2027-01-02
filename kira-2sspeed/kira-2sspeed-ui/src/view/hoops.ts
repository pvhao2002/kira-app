import { BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { sample, type Track } from '../sim/track';
import { HALF, type Gate } from '../sim/trials';

/** Metres up to the bar, and how thick the posts are. */
const [HIGH, THICK] = [2.7, 0.22];
const COLOURS = { next: new Color(0xffc526), ahead: new Color(0xff7a2f), through: new Color(0x2ee06f), missed: new Color(0xe2322b), finish: new Color(0xf6f8fa) };
const UP = new Vector3(0, 1, 0);

/** Gates to drive through, two posts and a bar each, and a wide one at the finish: one draw call. */
export class Hoops {
  readonly mesh: InstancedMesh;
  private readonly shown: string[] = [];

  /** `finish`: metres along the lap, null for none. */
  constructor(track: Track, private readonly gates: readonly Gate[], finish: number | null) {
    const count = gates.length + (finish === null ? 0 : 1);
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), count * 3);
    this.mesh.frustumCulled = false;
    const put = (n: number, s: number, d: number, half: number): void => {
      const i = sample(track, Math.round(s / track.ds));
      const [tx, tz] = [track.tx[i], track.tz[i]];
      const turn = new Quaternion().setFromAxisAngle(UP, Math.atan2(tx, tz));
      [-half, half, 0].forEach((side, k) => {
        const at = new Vector3(track.x[i] - tz * (d + side), track.y[i] + (k === 2 ? HIGH : HIGH / 2), track.z[i] + tx * (d + side));
        this.mesh.setMatrixAt(n * 3 + k, new Matrix4().compose(at, turn, k === 2 ? new Vector3(half * 2 + THICK, 0.5, THICK) : new Vector3(THICK, HIGH, THICK)));
      });
    };
    gates.forEach((g, n) => put(n, g.s, g.d, HALF));
    if (finish !== null) {
      put(gates.length, finish, 0, track.hw[sample(track, Math.round(finish / track.ds))] - 0.6);
      this.paint(gates.length, 'finish');
    }
    this.update();
    this.mesh.instanceColor?.setUsage(DynamicDrawUsage);
  }

  private paint(n: number, how: keyof typeof COLOURS): void {
    if (this.shown[n] === how) return;
    this.shown[n] = how;
    for (let k = 0; k < 3; k++) this.mesh.setColorAt(n * 3 + k, COLOURS[how]);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** The next one stands out. */
  update(): void {
    let next = true;
    this.gates.forEach(({ state }, n) => {
      this.paint(n, state === 'ahead' && next ? 'next' : state);
      if (state === 'ahead') next = false;
    });
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.mesh.dispose();
  }
}
