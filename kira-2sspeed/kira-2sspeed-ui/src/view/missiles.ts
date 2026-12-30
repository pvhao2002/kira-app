import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, DoubleSide, DynamicDrawUsage, ExtrudeGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Shape, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Skirmish } from '../sim/items';
import { canvasTexture, FONT } from './textures';

/** The same geometry with one colour, or one per corner. */
function dye(g: BufferGeometry, tint: (x: number, y: number, z: number) => string): BufferGeometry {
  const plain = g.index ? g.toNonIndexed() : g;
  const { position } = plain.attributes;
  const colors = new Float32Array(position.count * 3);
  const c = new Color();
  for (let i = 0; i < position.count; i++) c.set(tint(position.getX(i), position.getY(i), position.getZ(i))).toArray(colors, i * 3);
  const out = new BufferGeometry();
  out.setAttribute('position', position);
  out.setAttribute('color', new BufferAttribute(colors, 3));
  return out;
}

/** Five flaps, flat on the road. */
function peel(): BufferGeometry {
  const corners: number[] = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const at = (r: number, side: number, y: number): [number, number, number] => [Math.sin(a) * r + Math.cos(a) * side, y, Math.cos(a) * r - Math.sin(a) * side];
    const [top, l, r, tip] = [at(0, 0, 0.36), at(0.42, -0.24, 0.24), at(0.42, 0.24, 0.24), at(1, 0, 0.04)];
    corners.push(...top, ...l, ...r, ...l, ...tip, ...r);
  }
  const flaps = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  const stalk = new BoxGeometry(0.14, 0.34, 0.14).translate(0, 0.48, 0);
  return mergeGeometries([dye(flaps, (_, y) => (y > 0.3 ? '#fff0a0' : y > 0.1 ? '#ffd21f' : '#c98f10')), dye(stalk, () => '#7a5a16')]);
}

function sandal(): BufferGeometry {
  const sole = new Shape().absellipse(0, 0, 0.36, 0.78, 0, Math.PI * 2);
  const body = new ExtrudeGeometry(sole, { depth: 0.12, bevelEnabled: false, curveSegments: 10 }).rotateX(Math.PI / 2);
  const strap = (side: number): BufferGeometry => new BoxGeometry(0.1, 0.09, 0.72).rotateX(0.28).rotateY(side * 0.42).translate(side * 0.16, 0.12, 0.06);
  return mergeGeometries([dye(body, (_, y) => (y > -0.06 ? '#f4f7fb' : '#2d62c9')), dye(strap(1), () => '#2d62c9'), dye(strap(-1), () => '#1f4796')]);
}

const hat = (): BufferGeometry =>
  dye(new ConeGeometry(0.82, 0.5, 18, 5, true), (_, y) => (Math.round((y + 0.25) * 10) % 2 ? '#f3dfae' : '#dcbd7c'));

/** The box to drive through: a gift with a question mark on it. */
export const box = (): { geometry: BufferGeometry; material: MeshBasicMaterial } => ({
  geometry: new BoxGeometry(1.15, 1.15, 1.15),
  material: new MeshBasicMaterial({
    map: canvasTexture(128, 128, (g) => {
      g.fillStyle = '#0b8a5a';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#ffc526';
      g.fillRect(0, 0, 128, 12);
      g.fillRect(0, 116, 128, 12);
      g.fillRect(0, 0, 12, 128);
      g.fillRect(116, 0, 12, 128);
      g.fillStyle = '#fff';
      g.font = `800 96px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('?', 64, 70);
    }),
  }),
});

/** Skins on the road, slippers in the air and hats over the vehicles: one draw call each, and only when there is one. */
export class Missiles {
  readonly meshes: Object3D[];
  private readonly peels: InstancedMesh;
  private readonly sandals: InstancedMesh;
  private readonly hats: InstancedMesh;
  private readonly material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
  private readonly m = new Matrix4();
  private worn = 0;

  constructor(private readonly things: Skirmish, riders: number) {
    const make = (geometry: BufferGeometry, count: number): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, this.material, count);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      return mesh;
    };
    this.peels = make(peel(), things.peels.length);
    this.sandals = make(sandal(), things.sandals.length);
    this.hats = make(hat(), riders);
    this.meshes = [this.peels, this.sandals, this.hats];
  }

  /** Before the hats of this picture. */
  begin(): void {
    this.worn = 0;
  }

  /** One over this place; on a rider's head it has the size of a hat. */
  hat(x: number, y: number, z: number, size: number, time: number): void {
    this.hats.setMatrixAt(this.worn++, this.m.makeScale(size, size, size).setPosition(x, y + Math.sin(time * 3) * 0.04, z));
  }

  update(time: number): void {
    const { things, peels, sandals, hats, m } = this;
    let n = 0;
    for (const p of things.peels) if (p.on) peels.setMatrixAt(n++, m.makeRotationY(p.x + p.z).setPosition(p.x, p.y + 0.03, p.z));
    this.show(peels, n);
    n = 0;
    for (const s of things.sandals) if (s.on) sandals.setMatrixAt(n++, m.makeRotationY(s.yaw + time * 14).setPosition(s.x, s.y, s.z));
    this.show(sandals, n);
    this.show(hats, this.worn);
  }

  private show(mesh: InstancedMesh, count: number): void {
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = count > 0;
  }

  dispose(): void {
    for (const mesh of [this.peels, this.sandals, this.hats]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.material.dispose();
  }
}
