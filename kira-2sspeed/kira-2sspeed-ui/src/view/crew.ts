import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3, type Texture, type WebGLRenderer } from 'three';
import type { PeopleArt, Who } from '../art/load';
import { crossFade, mirror, Motion, toMatrix, type Act, type PeopleHead } from '../art/motion';
import type { Raw } from '../art/unpack';
import type { Look } from '../shop/catalog';
import { texture, type Air } from './air';
import { KIND, personMaterial, PersonUniforms } from './person';
import { blot, ShadowPicture } from './shadow';
import { riderOf, shadowMaterial } from './vehicle';

export interface Member {
  /** Gives everyone a face colour, hair and height of their own. */
  name: string;
  look: Look;
  act: Act;
}

/** Where people stand, the first one in front: x to the left, z towards the camera. Two rows, everyone in a gap of the other row. */
export type Place = readonly [x: number, z: number, y?: number];
export const PLACES: readonly Place[] = [[0.36, 1.0], [-0.68, 1.0], [1.40, 1.0], [-1.72, 1.0], [0.88, -0.4], [-0.16, -0.4], [1.92, -0.4], [-1.20, -0.4]];
/** Metres that all eight need from side to side, arms and name plates included. */
export const CREW_WIDE = 4.7;
const HIPS = 0.92;
/** Looks at the camera from the middle of the room. */
export const AHEAD = 0.14;
/** Seconds from one movement to the next. */
const FADE = 0.3;

/** How far an eyelid is down `t` seconds after it began to fall, 0 to 1. */
const lid = (t: number, hold: number): number => (t < 0 ? 0 : t < 0.07 ? t / 0.07 : t < 0.07 + hold ? 1 : Math.max(0, 1 - (t - 0.07 - hold) / 0.13));

/** Everybody blinks every few seconds, each at times of their own. */
export const blinkAt = (time: number, place: number): number => lid((time + place * 1.7) % (3.1 + ((place * 0.73) % 1.9)), 0.03);

/** She winks when she is ready, and now and then while she is looked at. `since`: seconds since the movement began. */
export const winkAt = (who: Who, act: Act, since: number): number =>
  who !== 'nu' ? 0 : act === 'ready' ? lid(since - 0.25, 0.32) : act === 'cool' ? lid((since % 9) - 1.4, 0.30) : 0;

/** What everyone of one kind shares. */
interface Kit {
  head: PeopleHead;
  shape: BufferGeometry;
  motion: Motion;
  map: Texture;
  relief: Texture;
}

interface Unit {
  group: Group;
  mesh: Mesh;
  shadow: Mesh;
  u: PersonUniforms;
  who: Who;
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

/**
 * The shape of a person for the graphics card. `part`: what a corner is made of, how open it is to light, how far it turns with a closing eye, and which way the
 * picture runs there: see `turns` in `art/graft.py`, 0 for nothing known. */
export function figure(raw: Raw): BufferGeometry {
  const { nv, cols, data } = raw;
  const part = new Uint8Array(nv * 4);
  const joint = new Uint8Array(nv * 4);
  const share = new Uint8Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const d = data!.subarray(i * cols, (i + 1) * cols);
    part.set([d[0], d[1], d[0] === KIND.SKIN || d[0] === KIND.LASH ? d[1] : 0, cols > 8 ? d[8] : 0], i * 4);
    joint.set(d.subarray(2, 5), i * 4);
    share.set(d.subarray(5, 8), i * 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(raw.position, 3));
  g.setAttribute('normal', new BufferAttribute(raw.normal!, 4, true));
  g.setAttribute('part', new BufferAttribute(part, 4));
  g.setAttribute('joint', new BufferAttribute(joint, 4));
  g.setAttribute('share', new BufferAttribute(share, 4, true));
  g.setAttribute('uv', new BufferAttribute(raw.uv!, 2));
  g.setIndex(new BufferAttribute(raw.index, 1));
  return g;
}

/** The people of a room: waiting, saying they are ready, dancing while the street is loaded. */
export class Crew {
  readonly group = new Group();
  private readonly units: Unit[] = [];
  private readonly picture: ShadowPicture;
  private readonly kits = new Map<Who, Kit>();
  private readonly feet: InstancedMesh;
  private readonly floor = { value: 0 };
  private time = 0;

  constructor(private readonly air: Air, private readonly fine: boolean, private readonly smooth: boolean) {
    this.picture = new ShadowPicture(air, 512, 11);
    this.feet = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blot('gl_FragColor = vec4(0.0, pow(max(0.0, 1.0 - length(vUv)), 1.2) * 0.9, 0.0, 1.0);'), PLACES.length);
    this.feet.frustumCulled = false;
    this.picture.scene.add(this.feet);
  }

  /** The files of a man or a woman are here. */
  learn(who: Who, { pack, colour, relief }: PeopleArt): void {
    if (this.kits.has(who)) return;
    const sharp = this.fine ? 4 : 1;
    this.kits.set(who, { head: pack.head, shape: figure(pack.meshes.get('body')!), motion: new Motion(pack), map: texture(colour, { sharp }), relief: texture(relief, { data: true, sharp }) });
  }

  knows(who: Who): boolean {
    return this.kits.has(who);
  }

  /** Who stands there and what they do, all of them known. The order gives the place; with `turn` one person stands alone in the middle, turned that way. */
  set(members: readonly Member[], turn: number | null = null, places = PLACES): void {
    while (this.units.length > members.length) this.drop(this.units.pop()!);
    members.forEach((member, i) => {
      const who = riderOf(member.look);
      let unit = this.units[i];
      if (unit && unit.who !== who) {
        this.drop(unit);
        this.units[i] = unit = this.make(who);
      } else if (!unit) {
        this.units[i] = unit = this.make(who);
      }
      const look = `${member.look.join()} ${member.name}`;
      if (unit.look !== look) {
        unit.look = look;
        unit.u.wear(member.look, member.name);
        unit.group.scale.setScalar(unit.u.tall);
      }
      const [x, z, y = 0] = turn === null ? places[i] : [0, 0];
      this.put(unit, x, z, turn ?? AHEAD - x * 0.10, y);
      if (unit.act !== member.act) {
        unit.before = unit.act;
        unit.act = member.act;
        unit.changed = this.time;
      }
    });
  }

  /** Turns the one who stands alone. */
  turn(angle: number): void {
    if (this.units.length === 1) this.put(this.units[0], 0, 0, angle);
  }

  private put({ group, shadow }: Unit, x: number, z: number, angle: number, y = 0): void {
    group.position.set(x, y, z);
    group.rotation.y = angle;
    group.updateMatrixWorld();
    shadow.matrix.copy(group.matrix);
    shadow.matrixWorldNeedsUpdate = true;
  }

  private make(who: Who): Unit {
    const { head, shape, motion, map, relief } = this.kits.get(who)!;
    const u = new PersonUniforms(motion.joints, head);
    const cloth = personMaterial(this.air, u, map, relief, { fine: this.fine, smooth: this.smooth });
    const dark = shadowMaterial(u, this.air.uSun, this.floor, true);
    const mesh = new Mesh(shape, cloth);
    const shadow = new Mesh(shape, dark);
    mesh.frustumCulled = shadow.frustumCulled = false;
    const group = new Group();
    shadow.matrixAutoUpdate = false;
    group.add(mesh);
    this.group.add(group);
    this.picture.scene.add(shadow);
    const pose = motion.pose();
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
      const { motion } = this.kits.get(unit.who)!;
      // While they wait nobody moves in step with anybody else; music puts them in time.
      const at = (act: Act): number => (act === 'dance' && beat !== null ? beat : this.time * (0.9 + 0.04 * i) + i * 1.37);
      motion.sample(unit.act, at(unit.act), unit.pose);
      const since = (this.time - unit.changed) / FADE;
      if (since < 1) {
        motion.sample(unit.before, at(unit.before), unit.old);
        crossFade(unit.pose, unit.old, 1 - since * since * (3 - 2 * since));
      }
      // Every other one moves the mirror image. Not the figure: there is writing on her suit.
      if (i % 2) mirror(unit.pose);
      for (let n = 0; n < motion.joints; n++) toMatrix(unit.pose, n, unit.u.parts[n].elements);
      const blink = blinkAt(this.time, i);
      unit.u.shut.set(Math.max(blink, winkAt(unit.who, unit.act, this.time - unit.changed)), blink);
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

  /** Lets go of the graphics memory while nobody is looking; it is filled again by itself when somebody does. */
  rest(): void {
    for (const { shape, map, relief } of this.kits.values()) {
      shape.dispose();
      map.dispose();
      relief.dispose();
    }
  }
}
