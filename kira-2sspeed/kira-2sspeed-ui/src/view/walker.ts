import { Group, Matrix4, Mesh, Vector3, type BufferGeometry, type Scene } from 'three';
import type { PeopleArt, VehicleArt, Who } from '../art/load';
import { crossFade, Motion, toMatrix, type Act } from '../art/motion';
import type { Look } from '../shop/catalog';
import { clamp } from '../sim/math';
import { texture, type Air } from './air';
import { blinkAt, figure } from './crew';
import { personMaterial, PersonUniforms } from './person';
import { helmetOf, riderOf, shadowMaterial, vehicleMaterial, VehicleUniforms } from './vehicle';

/** The joint of the head, as in `JOINTS` of `art/dancers.py`. */
const HEAD = 7;
const FADE = 0.3;
/** Seconds a helmet takes from the hand to the head. */
const DON = 0.55;

interface Kit {
  motion: Motion;
  body: Mesh;
  shadow: Mesh;
  helmet: Mesh;
  u: PersonUniforms;
  worn: VehicleUniforms;
  /** From where the helmet is in the file of the vehicle to the head of the figure. */
  fit: Vector3;
  own: { dispose(): void }[];
}

const lift = new Matrix4();
const at = new Vector3();

/** Somebody beside the road who waits for a ride, puts on a helmet and gets on. */
export class Walker {
  readonly group = new Group();
  private readonly kits = new Map<Who, Kit>();
  private who: Who = 'nam';
  /** Who was dressed last: their files may come later than somebody else is dressed. */
  private dressed: { look: Look; name: string } | null = null;
  private gone = false;
  private act: Act = 'idle';
  private before: Act = 'idle';
  private changed = -9;
  private time = 0;
  /** Seconds since the helmet was taken up, null while it is off. */
  private don: number | null = null;
  private readonly floor = { value: 0 };
  private pose: Float32Array = new Float32Array();
  private old: Float32Array = new Float32Array();

  /** `people` brings somebody's files when they are first needed. `rider`: a vehicle with everybody on it, for their helmets. `above`: the scene of the shadows on the road. */
  constructor(private readonly air: Air, private readonly people: (who: Who) => Promise<PeopleArt>, private readonly rider: VehicleArt, private readonly above: Scene, private readonly how: { fine: boolean; smooth: boolean; night: boolean }) {
    this.group.visible = false;
  }

  private make(who: Who, { pack, colour, relief }: PeopleArt): Kit {
    const { air, rider, above, how: { fine, smooth, night } } = this;
    const motion = new Motion(pack);
    const u = new PersonUniforms(motion.joints, pack.head);
    const shape: BufferGeometry = figure(pack.meshes.get('body')!);
    const [map, folds] = [texture(colour, { sharp: 2 }), texture(relief, { data: true, sharp: 2 })];
    const cloth = personMaterial(air, u, map, folds, { fine, smooth });
    const dark = shadowMaterial(u, air.uSun, this.floor, true);
    const { shape: hat, eye } = helmetOf(rider, who);
    const worn = new VehicleUniforms();
    const shell = vehicleMaterial(air, worn, { night, fine, street: true });
    const [body, shadow, helmet] = [new Mesh(shape, cloth), new Mesh(shape, dark), new Mesh(hat, shell)];
    for (const mesh of [body, shadow, helmet]) mesh.frustumCulled = false;
    shadow.matrixAutoUpdate = false;
    this.group.add(body, helmet);
    above.add(shadow);
    return { motion, body, shadow, helmet, u, worn, fit: new Vector3(...pack.head.eye).sub(eye).setX(0), own: [shape, map, folds, cloth, dark, hat, shell] };
  }

  /** Whose turn it is. */
  dress(look: Look, name: string): void {
    this.hide();
    this.who = riderOf(look);
    this.don = null;
    const mine = (this.dressed = { look, name });
    if (this.kits.has(this.who)) return this.wear();
    const { who } = this;
    this.people(who).then((art) => {
      if (this.gone) return;
      if (!this.kits.has(who)) this.kits.set(who, this.make(who, art));
      if (this.dressed === mine) this.wear();
      else this.show();
    }).catch((e: unknown) => console.error(e)); // nobody to be seen at the kerb, the marker is still there
  }

  private wear(): void {
    const { u, worn } = this.kits.get(this.who)!;
    u.wear(this.dressed!.look, this.dressed!.name);
    worn.wear(this.dressed!.look);
    this.pose = this.kits.get(this.who)!.motion.pose();
    this.old = this.pose.slice();
    this.group.scale.setScalar(u.tall);
    this.group.updateMatrix();
    this.show();
  }

  /** Only whose turn it is, where they stand. */
  private show(): void {
    for (const [who, { body, shadow, helmet }] of this.kits) {
      body.visible = shadow.visible = who === this.who && this.group.visible;
      if (!body.visible) helmet.visible = false;
      shadow.matrix.copy(this.group.matrix);
      shadow.matrixWorldNeedsUpdate = true;
    }
  }

  hide(): void {
    this.group.visible = false;
    this.show();
  }

  /** Stands there, `road` high above the sea. */
  place(x: number, y: number, z: number, yaw: number, road: number, s: number, d: number): void {
    const { group } = this;
    group.visible = true;
    group.position.set(x, y, z);
    group.rotation.y = yaw;
    group.updateMatrix();
    this.show();
    this.floor.value = road;
    this.kits.get(this.who)?.worn.at.set(s, d, y - road);
  }

  do(act: Act): void {
    if (act === this.act) return;
    this.before = this.act;
    this.act = act;
    this.changed = this.time;
  }

  /** Puts the helmet on, or takes it off at once. */
  helmet(on: boolean): void {
    this.don = on ? (this.don ?? 0) : null;
  }

  update(dt: number): void {
    this.time += dt;
    const kit = this.kits.get(this.who);
    if (!this.group.visible || !kit) return;
    const { motion, u, worn, helmet, fit } = kit;
    const { pose, old, time } = this;
    motion.sample(this.act, time, pose);
    const since = (time - this.changed) / FADE;
    if (since < 1) {
      motion.sample(this.before, time, old);
      crossFade(pose, old, 1 - since * since * (3 - 2 * since));
    }
    for (let n = 0; n < motion.joints; n++) toMatrix(pose, n, u.parts[n].elements);
    u.shut.setScalar(blinkAt(time, 0));
    helmet.visible = this.don !== null;
    if (this.don === null) return;
    this.don += dt;
    // It comes down from above.
    const up = 1 - clamp(this.don / DON, 0, 1);
    worn.parts[6].copy(u.parts[HEAD]).multiply(lift.makeTranslation(at.copy(fit).setY(fit.y + up * up * 0.42)));
  }

  dispose(): void {
    this.gone = true;
    for (const { own, shadow } of this.kits.values()) {
      this.above.remove(shadow);
      for (const it of own) it.dispose();
    }
  }
}
