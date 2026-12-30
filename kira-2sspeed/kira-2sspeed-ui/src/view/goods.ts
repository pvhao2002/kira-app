import { DynamicDrawUsage, InstancedMesh, Matrix4, type BufferGeometry, type Material, type Vector3 } from 'three';
import type { Pickups } from '../sim/pickups';

const SEEN = 150;
/** Metres above the road, and how far up and down they float. */
const [LIFT, SWAY] = [0.95, 0.12];

/** Everything of one kind that lies on the road, turning slowly: one draw call. Takes over the geometry and the material. */
export class Goods {
  readonly mesh: InstancedMesh;
  private readonly m = new Matrix4();

  constructor(private readonly things: Pickups, geometry: BufferGeometry, material: Material) {
    this.mesh = new InstancedMesh(geometry, material, things.count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }

  /** `ms` of the race tells which ones are there. */
  update(time: number, ms: number, eye: Vector3): void {
    const { things, mesh, m } = this;
    const { at } = things;
    let n = 0;
    for (let i = 0; i < things.count; i++) {
      const x = at[i * 3];
      const z = at[i * 3 + 2];
      if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > SEEN * SEEN || !things.there(i, ms)) continue;
      m.makeRotationY(time * 2.2 + i).setPosition(x, at[i * 3 + 1] + LIFT + Math.sin(time * 2.6 + i) * SWAY, z);
      mesh.setMatrixAt(n++, m);
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    const { geometry, material } = this.mesh;
    geometry.dispose();
    const { map } = material as Material & { map?: { dispose(): void } | null };
    map?.dispose();
    (material as Material).dispose();
    this.mesh.dispose();
  }
}
