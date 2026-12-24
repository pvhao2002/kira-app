import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3, type WebGLRenderer } from 'three';
import type { PeopleArt } from '../art/load';
import { crossFade, Motion, toMatrix, type Act } from '../art/motion';
import type { Raw } from '../art/unpack';
import type { Look } from '../shop/catalog';
import type { Air } from './air';
import { blot, ShadowPicture } from './shadow';
import { riderOf, shadowMaterial, vehicleMaterial, VehicleUniforms } from './vehicle';

export interface Member {
  look: Look;
  act: Act;
}

/** Where people stand, the first one in front: x to the left, z towards the camera. Two rows, everyone in a gap of the other row. */
export const PLACES: readonly [x: number, z: number][] = [[0.36, 1.0], [-0.68, 1.0], [1.40, 1.0], [-1.72, 1.0], [0.88, -0.4], [-0.16, -0.4], [1.92, -0.4], [-1.20, -0.4]];
/** Metres that all eight need from side to side, arms and name plates included. */
export const CREW_WIDE = 4.7;
const HIPS = 0.92;
/** Seconds from one movement to the next. */
const FADE = 0.3;

interface Unit {
  group: Group;
  mesh: Mesh;
  shadow: Mesh;
  u: VehicleUniforms;
  who: 'nam' | 'nu';
  look: string;
  act: Act;
  before: Act;
  changed: number;
  pose: Float32Array;
  old: Float32Array;
  own: { dispose(): void }[];
}

const m = new Matrix4();
const flat = new Quaternion();
const pos = new Vector3();
const size = new Vector3();
const NONE = new Matrix4().makeScale(0, 0, 0);

function figure(raw: Raw): BufferGeometry {
  const { nv, cols, data } = raw;
  const part = new Uint8Array(nv * 4);
  const joint = new Uint8Array(nv * 4);
  const share = new Uint8Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const d = data!.subarray(i * cols, (i + 1) * cols);
    part.set([d[0], 0, d[1]], i * 4);
    joint.set(d.subarray(2, 5), i * 4);
    share.set(d.subarray(5, 8), i * 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(raw.position, 3));
  g.setAttribute('normal', new BufferAttribute(raw.normal!, 4, true));
  g.setAttribute('part', new BufferAttribute(part, 4));
  g.setAttribute('joint', new BufferAttribute(joint, 4));
  g.setAttribute('share', new BufferAttribute(share, 4, true));
  g.setIndex(new BufferAttribute(raw.index, 1));
  return g;
}

/** The people of a room: waiting, saying they are ready, dancing while the street is loaded. */
export class Crew {
  readonly group = new Group();
  private readonly units: Unit[] = [];
  private readonly picture: ShadowPicture;
  private readonly shapes: Record<'nam' | 'nu', BufferGeometry>;
  private readonly motions: Record<'nam' | 'nu', Motion>;
  private readonly feet: InstancedMesh;
  private readonly floor = { value: 0 };
  private time = 0;

  constructor(art: Record<'nam' | 'nu', PeopleArt>, private readonly air: Air, private readonly fine: boolean) {
    const of = <T>(make: (a: PeopleArt) => T) => ({ nam: make(art.nam), nu: make(art.nu) });
    this.shapes = of((a) => figure(a.pack.meshes.get('body')!));
    this.motions = of((a) => new Motion(a.pack));
    this.picture = new ShadowPicture(air, 512, 11);
    this.feet = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blot('gl_FragColor = vec4(0.0, pow(max(0.0, 1.0 - length(vUv)), 1.2) * 0.9, 0.0, 1.0);'), PLACES.length);
    this.feet.frustumCulled = false;
    this.picture.scene.add(this.feet);
  }

  /** Who stands there and what they do. The order gives the place. */
  set(members: readonly Member[]): void {
    while (this.units.length > members.length) this.drop(this.units.pop()!);
    members.forEach((member, i) => {
      const who = riderOf(member.look);
      let unit = this.units[i];
      if (unit && unit.who !== who) {
        this.drop(unit);
        this.units[i] = unit = this.make(who, i);
      } else if (!unit) {
        this.units[i] = unit = this.make(who, i);
      }
      const look = member.look.join();
      if (unit.look !== look) {
        unit.look = look;
        unit.u.wear(member.look);
      }
      if (unit.act !== member.act) {
        unit.before = unit.act;
        unit.act = member.act;
        unit.changed = this.time;
      }
    });
  }

  private make(who: 'nam' | 'nu', i: number): Unit {
    const u = new VehicleUniforms(this.motions[who].joints);
    const cloth = vehicleMaterial(this.air, u, { night: false, fine: this.fine, street: false, skin: true });
    const dark = shadowMaterial(u, this.air.uSun, this.floor, true);
    const mesh = new Mesh(this.shapes[who], cloth);
    const shadow = new Mesh(this.shapes[who], dark);
    mesh.frustumCulled = shadow.frustumCulled = false;
    const group = new Group();
    const [x, z] = PLACES[i];
    group.position.set(x, 0, z);
    // Everyone turns a little towards the camera, and every other one dances the mirror image.
    group.rotation.y = -x * 0.10 + 0.14;
    group.scale.x = i % 2 ? -1 : 1;
    group.updateMatrixWorld();
    shadow.matrixAutoUpdate = false;
    shadow.matrix.copy(group.matrix);
    group.add(mesh);
    this.group.add(group);
    this.picture.scene.add(shadow);
    const pose = this.motions[who].pose();
    return { group, mesh, shadow, u, who, look: '', act: 'idle', before: 'idle', changed: -9, pose, old: pose.slice(), own: [cloth, dark] };
  }

  private drop(unit: Unit): void {
    this.group.remove(unit.group);
    this.picture.scene.remove(unit.shadow);
    for (const it of unit.own) it.dispose();
  }

  /** `beat`: seconds since the music began, null when there is none. */
  update(dt: number, beat: number | null): void {
    this.time += dt;
    this.units.forEach((unit, i) => {
      const motion = this.motions[unit.who];
      // While they wait nobody moves in step with anybody else; music puts them in time.
      const at = (act: Act): number => (act === 'dance' && beat !== null ? beat : this.time * (0.9 + 0.04 * i) + i * 1.37);
      motion.sample(unit.act, at(unit.act), unit.pose);
      const since = (this.time - unit.changed) / FADE;
      if (since < 1) {
        motion.sample(unit.before, at(unit.before), unit.old);
        crossFade(unit.pose, unit.old, 1 - since * since * (3 - 2 * since));
      }
      for (let n = 0; n < motion.joints; n++) toMatrix(unit.pose, n, unit.u.parts[n].elements);
    });
    for (let i = 0; i < PLACES.length; i++) {
      const unit = this.units[i];
      if (unit) {
        // Below the hips, which go with the dance.
        const e = unit.u.parts[0].elements;
        m.compose(pos.set(unit.group.position.x + (e[4] * HIPS + e[12]) * unit.group.scale.x, 0, unit.group.position.z + e[6] * HIPS + e[14]), flat, size.set(1.15, 1, 0.85));
      }
      this.feet.setMatrixAt(i, unit ? m : NONE);
    }
    this.feet.instanceMatrix.needsUpdate = true;
  }

  shadows(renderer: WebGLRenderer): void {
    this.picture.draw(renderer, 0, 0);
  }

  dispose(): void {
    for (const unit of this.units.splice(0)) this.drop(unit);
    this.picture.dispose();
    this.shapes.nam.dispose();
    this.shapes.nu.dispose();
    this.feet.geometry.dispose();
    (this.feet.material as { dispose(): void }).dispose();
    this.feet.dispose();
  }
}
