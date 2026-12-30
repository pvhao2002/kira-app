import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CARS } from '../shop/catalog';
import { HALF_BEAT } from '../sound';
import { MAPS, trackOf } from '../sim/maps';
import { locate, sample } from '../sim/track';
import { figure } from '../view/crew';
import { KIND } from '../view/person';
import { slot } from '../view/vehicle';
import type { KitHead, StreetHead } from './load';
import { crossFade, mirror, Motion, toMatrix, type PeopleHead } from './motion';
import { STREAM } from '../sim/traffic';
import { unpack } from './unpack';

const dir = new URL('.', import.meta.url).pathname;
const open = <H>(name: string) => unpack<H>(new Uint8Array(gunzipSync(readFileSync(dir + name))));
const files = (sub: string) => readdirSync(dir + sub).filter((f) => f.endsWith('.bin'));

describe('art files', () => {
  it.each([...files('streets').map((f) => `streets/${f}`), ...files('vehicles').map((f) => `vehicles/${f}`)])('%s is whole', (name) => {
    const { meshes } = open(name);
    expect(meshes.size).toBeGreaterThan(0);
    for (const m of meshes.values()) {
      let top = 0;
      for (const i of m.index) top = Math.max(top, i);
      expect(top, m.name).toBe(m.nv - 1);
      for (let c = 0; c < 3; c++) {
        expect(Number.isFinite(m.lo[c]) && Number.isFinite(m.hi[c]), m.name).toBe(true);
        expect(m.hi[c] - m.lo[c], m.name).toBeLessThan(4000);
      }
      if (!m.normal) continue;
      let odd = 0;
      for (let i = 0; i < m.nv; i++) {
        const l = Math.hypot(m.normal[i * 4], m.normal[i * 4 + 1], m.normal[i * 4 + 2]);
        if (Math.abs(l - 127) > 3) odd++;
      }
      expect(odd / m.nv, `${m.name}: normals of length one`).toBeLessThan(0.02);
    }
  });

  it('has every vehicle, near and far, with a man and a woman', () => {
    for (const car of CARS) {
      for (const level of ['hi', 'lo']) {
        const { meshes } = open(`vehicles/${car.model}.${level}.bin`);
        for (const part of ['body', 'nam', 'nu', 'shade']) expect(meshes.has(part), `${car.model} ${part}`).toBe(true);
        const body = meshes.get('body')!;
        // Wheels on the road, nose towards +z, as long as such a thing is.
        expect(Math.abs(body.lo[1]), car.model).toBeLessThan(0.03);
        const length = body.hi[2] - body.lo[2];
        expect(length).toBeGreaterThan(car.wheels === 2 ? 1.6 : 4.2);
        expect(length).toBeLessThan(car.wheels === 2 ? 2.2 : 6);
      }
    }
  });

  it('has everybody in the rush hour, as big as the rules say', () => {
    const { meshes } = open('vehicles/traffic.bin');
    let triangles = 0;
    for (const { name, wide, long } of STREAM) {
      const m = meshes.get(name)!;
      expect(Math.abs(m.hi[2] - m.lo[2] - long * 2), name).toBeLessThan(0.2);
      // Mirrors stick out.
      expect((m.hi[0] - m.lo[0]) / 2 - wide, name).toBeLessThan(0.35);
      expect(m.lo[1], name).toBeGreaterThan(-0.08);
      triangles += m.index.length / 3;
    }
    expect(triangles).toBeLessThan(13_000);
  });

  it.each(['nam', 'nu'])('seats %s on every vehicle in what is worn on foot', (who) => {
    for (const { model } of CARS) {
      for (const level of ['hi', 'lo']) {
        const m = open(`vehicles/${model}.${level}.bin`).meshes.get(who)!;
        const name = `${model}.${level}`;
        const area = new Map<number, number>();
        let all = 0;
        for (let i = 0; i < m.index.length; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(m.position, m.index[i + k] * 3));
          const [kind, big] = [m.data![m.index[i] * m.cols], b.sub(a).cross(c.sub(a)).length() / 2];
          area.set(kind, (area.get(kind) ?? 0) + big);
          all += big;
        }
        const share = (what: string): number => (area.get(slot(what)) ?? 0) / all;
        // A jacket from the shop shows, but does not dye everything: he wears a vest over it, her suit takes it on its panels only.
        expect(share('jacket'), name).toBeGreaterThan(0.08);
        expect(share('jacket'), name).toBeLessThan(0.24);
        expect(share('jeans'), `${name}: his trousers, the black of her suit`).toBeGreaterThan(0.15);
        if (who === 'nam') expect(share('matte'), `${name}: vest, pouches, pads`).toBeGreaterThan(0.12);
        // A quarter of the two before was skin; the head inside the helmet counts too.
        else expect(share('skin'), `${name}: fingers and face only`).toBeLessThan(0.12);
        // What the two before them wore: white trainers, white sleeves.
        for (const old of ['shoe', 'plate', 'rib']) expect(share(old), `${name}: ${old}`).toBe(0);
      }
    }
  });

  it('has a man and a woman who stand, cheer and dance on their feet', () => {
    for (const who of ['nam', 'nu']) {
      const pack = open<PeopleHead>(`people/${who}.bin`);
      const body = pack.meshes.get('body')!;
      expect(body.cols).toBe(8);
      const motion = new Motion(pack);
      expect(motion.joints).toBe(20);
      expect(pack.head.bpm, 'steps in time with the music').toBe(30 / HALF_BEAT);
      const pose = motion.pose();
      const e = Array.from({ length: motion.joints }, () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      /** Lowest and highest corner of the figure at a moment. */
      const reach = (act: 'idle' | 'cool' | 'ready' | 'dance', t: number): [number, number] => {
        motion.sample(act, t, pose);
        e.forEach((m, n) => toMatrix(pose, n, m));
        let [lo, hi] = [Infinity, -Infinity];
        for (let v = 0; v < body.nv; v++) {
          let y = 0;
          for (let k = 0; k < 3; k++) {
            const m = e[body.data![v * 8 + 2 + k]];
            const p = [0, 1, 2].map((c) => body.position[v * 3 + c]);
            y += (body.data![v * 8 + 5 + k] / 255) * (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]);
          }
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
        return [lo, hi];
      };
      for (let v = 0; v < body.nv; v++) expect(body.data![v * 8 + 5] + body.data![v * 8 + 6] + body.data![v * 8 + 7]).toBe(255);
      for (const act of ['idle', 'cool', 'ready', 'dance'] as const) {
        for (let k = 0; k < 8; k++) {
          const [lo, hi] = reach(act, (motion.length(act) * k) / 8 + 0.03);
          expect(Math.abs(lo), `${who} ${act} ${k}: feet on the ground`).toBeLessThan(0.045);
          expect(hi, `${who} ${act} ${k}`).toBeGreaterThan(1.5);
          expect(hi, `${who} ${act} ${k}`).toBeLessThan(2.35);
        }
      }
      // Half way between two movements a joint is still a turn, not a squeeze.
      const other = motion.pose();
      motion.sample('idle', 0.4, pose);
      motion.sample('dance', 3.1, other);
      crossFade(pose, other, 0.5);
      for (let j = 0; j < pose.length; j += 7) expect(Math.hypot(pose[j], pose[j + 1], pose[j + 2], pose[j + 3])).toBeCloseTo(1, 5);
    }
  });

  it('has people light enough for eight in one room, every corner with its place in their picture', () => {
    const size = (name: string): number => statSync(dir + name).size / 1024;
    for (const who of ['nam', 'nu']) {
      const body = open<PeopleHead>(`people/${who}.bin`).meshes.get('body')!;
      expect(body.index.length / 3, who).toBeLessThan(13_000);
      expect(size(`people/${who}.bin`) + size(`people/${who}.webp`) + size(`people/${who}.relief.webp`), who).toBeLessThan(330);
      const kinds = new Set<number>();
      for (let v = 0; v < body.nv; v++) {
        kinds.add(body.data![v * 8]);
        for (const q of body.uv!.subarray(v * 2, v * 2 + 2)) expect(q >= 0 && q <= 1, `${who} ${v}`).toBe(true);
      }
      // His lashes are painted; she wears a suit in one piece, so no trousers, and boots of the same cloth.
      const { SKIN, CLOTH, JACKET, HAIR, EYE, LEATHER, METAL, TROUSERS, LASH, GEAR } = KIND;
      expect([...kinds].sort(), who).toEqual([SKIN, CLOTH, JACKET, HAIR, EYE, ...(who === 'nu' ? [METAL, LASH] : [LEATHER, METAL, TROUSERS]), GEAR]);
    }
  });

  it('dresses her in a racing suit that leaves only head, throat and fingers free', () => {
    const { head, meshes } = open<PeopleHead>('people/nu.bin');
    const body = meshes.get('body')!;
    const [, eye] = head.eye;
    /** Lowest, highest and furthest from the middle that one kind of thing gets. */
    const reach = (kind: number, on = (_x: number, _y: number) => true): { lo: number; hi: number; out: number } => {
      const r = { lo: Infinity, hi: -Infinity, out: 0 };
      for (let v = 0; v < body.nv; v++) {
        const [x, y] = body.position.subarray(v * 3);
        if (body.data![v * 8] !== kind || !on(Math.abs(x), y)) continue;
        r.lo = Math.min(r.lo, y);
        r.hi = Math.max(r.hi, y);
        r.out = Math.max(r.out, Math.abs(x));
      }
      return r;
    };
    const suit = reach(KIND.JACKET);
    expect(suit.lo, 'down to the soles').toBeLessThan(0.02);
    expect(suit.hi, 'up to the collar').toBeGreaterThan(eye - 0.22);
    const hands = reach(KIND.SKIN, (x) => x > 0.3);
    expect(suit.out, 'sleeves down to the gloves').toBeGreaterThan(hands.out - 0.16);
    expect(reach(KIND.SKIN, (x) => x <= 0.3).lo, 'no skin below the collarbones').toBeGreaterThan(eye - 0.32);
  });

  it('dresses people so that a jacket from the shop shows: it dyes at least a sixth of what they wear', () => {
    const { CLOTH, JACKET, LEATHER, METAL, TROUSERS, GEAR } = KIND;
    const WORN = [CLOTH, JACKET, LEATHER, METAL, TROUSERS, GEAR];
    // On her suit the picture says which spots take the dye; e2e/solo.mjs looks at that.
    for (const who of ['nam', 'nu']) {
      const body = open<PeopleHead>(`people/${who}.bin`).meshes.get('body')!;
      let [worn, dyed] = [0, 0];
      for (let i = 0; i < body.index.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(body.position, body.index[i + k] * 3));
        const kind = body.data![body.index[i] * 8];
        if (!WORN.includes(kind)) continue;
        const area = b.sub(a).cross(c.sub(a)).length() / 2;
        worn += area;
        if (kind === JACKET) dyed += area;
      }
      expect(dyed / worn, who).toBeGreaterThan(1 / 6);
    }
  });

  it('lets no hand and no forearm go into what is worn on the chest, at any moment of the dance', () => {
    const CHEST = [2, 3, 4, 5], ARMS = [10, 11, 12, 13];
    // The spots of a triangle that are looked at, a centimetre or two from each other.
    const shares = [[1, 0], [0, 1], [0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.34, 0.33], [0.66, 0.17], [0.17, 0.66], [0.17, 0.17]];
    for (const who of ['nam', 'nu']) {
      const pack = open<PeopleHead>(`people/${who}.bin`);
      const { position, normal, data, index, nv } = pack.meshes.get('body')!;
      const motion = new Motion(pack);
      const [pose, joint] = [motion.pose(), new Matrix4()];
      const parts = Array.from({ length: motion.joints }, () => new Float32Array(16));
      const at = new Float32Array(nv * 3);
      const on = (v: number, which: number[]): boolean => which.includes(data![v * 8 + 2]);
      const arms = Array.from({ length: nv }, (_, v) => v).filter((v) => on(v, ARMS));
      const front: number[] = [];
      for (let i = 0; i < index.length; i += 3) {
        const corners = [index[i], index[i + 1], index[i + 2]];
        // Above the waist: a hand may rest on the hip.
        if (corners.every((v) => on(v, CHEST) && Math.abs(position[v * 3]) < 0.17 && position[v * 3 + 1] > pack.head.eye[1] * 0.69 && normal![v * 4 + 2] > 40)) front.push(...corners);
      }
      const used = [...new Set([...arms, ...front])];
      let worst = { deep: 0, seconds: 0 };
      for (let seconds = 0; seconds < motion.length('dance'); seconds += 0.1) {
        motion.sample('dance', seconds, pose);
        for (let n = 0; n < motion.joints; n++) {
          toMatrix(pose, n, joint.elements);
          parts[n].set(joint.elements);
        }
        for (const v of used) {
          const [x, y, z] = [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]];
          for (let c = 0; c < 3; c++) {
            at[v * 3 + c] = 0;
            for (let k = 0; k < 3; k++) {
              const e = parts[data![v * 8 + 2 + k]];
              at[v * 3 + c] += (data![v * 8 + 5 + k] / 255) * (e[c] * x + e[4 + c] * y + e[8 + c] * z + e[12 + c]);
            }
          }
        }
        // How far forward the chest reaches, for every square of a centimetre.
        const most = new Map<number, number>();
        const cell = (x: number, y: number): number => Math.round(x * 100) * 1000 + Math.round(y * 100);
        for (let i = 0; i < front.length; i += 3) {
          for (const [p, q] of shares) {
            const spot = (c: number): number => at[front[i] * 3 + c] * p + at[front[i + 1] * 3 + c] * q + at[front[i + 2] * 3 + c] * (1 - p - q);
            const key = cell(spot(0), spot(1));
            most.set(key, Math.max(most.get(key) ?? -9, spot(2)));
          }
        }
        for (const v of arms) {
          const deep = (most.get(cell(at[v * 3], at[v * 3 + 1])) ?? -9) - at[v * 3 + 2];
          if (deep > worst.deep && deep < 0.25) worst = { deep, seconds };
        }
      }
      expect(worst.deep, `${who}: metres, ${worst.seconds.toFixed(1)} s into the dance`).toBeLessThan(0.012);
    }
  });

  it('has the middle of the face on the edge of the picture: from afar no cloth beside it shines through', () => {
    for (const who of ['nam', 'nu']) {
      const { head, meshes } = open<PeopleHead>(`people/${who}.bin`);
      const { position, data, uv, nv } = meshes.get('body')!;
      let [found, off] = [0, 0];
      for (let v = 0; v < nv; v++) {
        const [x, y, z] = position.subarray(v * 3, v * 3 + 3);
        // From the hair to the chin.
        if (data![v * 8] !== KIND.SKIN || Math.abs(x) > 0.0003 || z < 0 || Math.abs(y - head.eye[1]) > 0.09) continue;
        found++;
        off = Math.max(off, uv![v * 2]);
      }
      expect(found, who).toBeGreaterThan(20);
      expect(off, `${who}: part of the picture's width`).toBeLessThan(0.0005);
    }
  });

  it('knows the mirror image of a movement: every corner goes where its twin on the other side would', () => {
    for (const who of ['nam', 'nu']) {
      const pack = open<PeopleHead>(`people/${who}.bin`);
      const { position, data, nv } = pack.meshes.get('body')!;
      const motion = new Motion(pack);
      const [pose, image] = [motion.pose(), motion.pose()];
      motion.sample('dance', 1.3, pose);
      image.set(pose);
      mirror(image);
      const joints = [pose, image].map((q) => Array.from({ length: motion.joints }, (_, n) => {
        const m = new Matrix4();
        toMatrix(q, n, m.elements);
        return m;
      }));
      const corner = (v: number): Vector3 => new Vector3().fromArray(position, v * 3);
      const moved = (which: number, v: number): Vector3 => {
        const to = new Vector3();
        for (let k = 0; k < 3; k++) to.addScaledVector(corner(v).applyMatrix4(joints[which][data![v * 8 + 2 + k]]), data![v * 8 + 5 + k] / 255);
        return to;
      };
      // Head and hands were modelled once and mirrored, so their corners have exact twins.
      const key = ({ x, y, z }: Vector3): string => [x, y, z].map((q) => Math.round(q * 5000)).join();
      const left = new Map<string, number>();
      for (let v = 0; v < nv; v++) if (data![v * 8] === KIND.SKIN && position[v * 3] > 0.004) left.set(key(corner(v)), v);
      let [pairs, apart] = [0, 0];
      for (let v = 0; v < nv; v++) {
        const twin = position[v * 3] < -0.004 ? left.get(key(corner(v).multiply(new Vector3(-1, 1, 1)))) : undefined;
        if (twin === undefined || data![v * 8] !== KIND.SKIN) continue;
        pairs++;
        apart = Math.max(apart, moved(1, v).distanceTo(moved(0, twin).multiply(new Vector3(-1, 1, 1))));
      }
      expect(pairs, who).toBeGreaterThan(300);
      expect(apart, `${who}: metres`).toBeLessThan(0.004);
    }
  });

  it('has buckles that do not bend: all corners of one go with the same joints', () => {
    for (const who of ['nam', 'nu']) {
      const body = open<PeopleHead>(`people/${who}.bin`).meshes.get('body')!;
      const moves = new Set<string>();
      for (let v = 0; v < body.nv; v++) if (body.data![v * 8] === KIND.METAL) moves.add(body.data!.subarray(v * 8 + 2, v * 8 + 8).join());
      expect(moves.size, who).toBe(1);
    }
  });

  it('has lids that close over both eyes, and nothing else on a person that moves with them', () => {
    for (const who of ['nam', 'nu']) {
      const { head, meshes } = open<PeopleHead>(`people/${who}.bin`);
      const body = meshes.get('body')!;
      const part = figure(body).getAttribute('part');
      const lids = [0, 0];
      for (let v = 0; v < body.nv; v++) {
        if (part.getZ(v) === 0) continue;
        const [x, y, z] = body.position.subarray(v * 3);
        expect(Math.hypot(Math.abs(x) - head.eye[0], y - head.eye[1], z - head.eye[2]), `${who} ${v}`).toBeLessThan(0.04);
        lids[x > 0 ? 0 : 1]++;
      }
      expect(Math.min(...lids), who).toBeGreaterThan(10);
    }
  });

  it('has a picture of everybody who stands beside a road, from every side', () => {
    const { crowd } = open<KitHead>('streets/kit.bin').head;
    let next = 0;
    for (const { name, cell, poses, calm } of crowd.people) {
      expect(cell, name).toBe(next);
      // Who moves all the time needs two poses for it.
      expect(poses, name).toBeGreaterThan(calm ? 0 : 1);
      next += poses * crowd.sides.length;
    }
    expect(crowd.people.length).toBe(28);
    // The streets know them by number: whoever was there first stays first.
    expect([crowd.people[0].name, crowd.people[19].name, crowd.people[20].name]).toEqual(['phone', 'office woman', 'student']);
    expect(next).toBeLessThanOrEqual(crowd.across * crowd.down);
    expect([...crowd.sides].sort((a, b) => a - b)).toEqual(crowd.sides);
    /** Width and height, from the head of the file. */
    const measure = (name: string): [number, number] => {
      const b = readFileSync(dir + name);
      return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    };
    const [w, h] = measure('streets/crowd.webp');
    expect(w / crowd.across / (h / crowd.down)).toBeCloseTo(crowd.wide / crowd.high, 5);
    expect(measure('streets/crowd.relief.webp')).toEqual([w / 2, h / 2]);
    const size = (name: string): number => statSync(dir + name).size / 1024;
    expect(size('streets/crowd.webp') + size('streets/crowd.relief.webp'), 'KB').toBeLessThan(850);
    for (const { id } of MAPS) {
      for (const [who, , , , , big] of open<StreetHead>(`streets/${id}.bin`).head.cards) {
        expect(who, id).toBeLessThan(crowd.people.length);
        if (who >= 0) expect(Math.abs(big - 1), `${id}: ${big}`).toBeLessThan(0.12);
      }
    }
  });

  it('has a picture of everything that runs along a road for miles: barriers, rails, fences, hedges', () => {
    const { strips } = open<KitHead>('streets/kit.bin').head;
    let under = 0;
    for (const [from, to, long, high] of [...strips].sort((a, b) => a[0] - b[0])) {
      // One above the other in the picture, with some air between them.
      expect(from).toBeGreaterThanOrEqual(under);
      expect(to).toBeGreaterThan(from);
      expect(long).toBeGreaterThan(2);
      expect(high).toBeGreaterThan(0.5);
      expect(high).toBeLessThan(4);
      under = to + 0.003;
    }
    expect(under).toBeLessThan(1.01);
    for (const { id } of MAPS) for (const [who] of open<StreetHead>(`streets/${id}.bin`).head.cards) expect(who, id).toBeGreaterThanOrEqual(-strips.length);
  });

  it('has every street, laid out along its own road', () => {
    const kit = open('streets/kit.bin').meshes;
    for (const [n, map] of MAPS.entries()) {
      const { head, meshes, tables } = open<StreetHead>(`streets/${map.id}.bin`);
      expect(head.fronts.length, map.id).toBeGreaterThan(40);
      expect(tables.frontLight.length).toBe(head.fronts.length * 24);
      expect(tables.treeLight.length).toBe(head.trees.length * 2);
      expect(tables.propLight.length).toBe((head.props.length + head.cards.length) * 2);
      const track = trackOf(n);
      let lined = 0;
      for (const [kind, x, , z, , , , , s] of head.fronts) {
        expect(meshes.has(`front${kind}`)).toBe(true);
        let off = Infinity;
        for (let i = 0; i < track.n; i++) off = Math.min(off, Math.hypot(x - track.x[i], z - track.z[i]) - track.hw[i]);
        expect(off, `${map.id}: a house on the road at ${s} m`).toBeGreaterThan(2);
        // The farthest ones, 149 m away, end the rows that stand in line with the convention centre, itself 130 m wide.
        expect(off, `${map.id}: a house nowhere near the road at ${s} m`).toBeLessThan(150);
        // Beside a flyover they stand back, on the ground below it.
        const below = [...head.sides.left, ...head.sides.right].some(([from, to, side]) => side === 'flyover' && s / track.length >= from && s / track.length < to);
        if (off < head.pave + (below ? 18 : 3)) lined++;
      }
      // The rest lines the side streets and closes the squares around landmarks.
      expect(lined / head.fronts.length, map.id).toBeGreaterThan(0.6);
      for (const kind of head.kinds) expect(kit.has(`prop:${kind}`) || meshes.has(`prop:${kind}`), kind).toBe(true);
      for (const { name } of meshes.values()) if (/^(wires|cables)/.test(name)) expect(Number(name.split(':')[1]), name).toBeLessThan(track.length + 30);
    }
  });

  // Plates have their corners in the posts beside them, where it is dark: that must not make the whole plate dark.
  it('lets the light onto its arches and signs, and keeps the arches above what one sees from the grid', () => {
    for (const { id } of MAPS) {
      const things = [...open(`streets/${id}.bin`).meshes.values()].filter((m) => /^prop:(gate|plate|bien|cong) /.test(m.name));
      expect(things.some((m) => m.name === 'prop:gate start'), id).toBe(true);
      for (const m of things) {
        const at = (v: number): Vector3 => new Vector3().fromArray(m.position, v * 3);
        // By colour; of the front and the back the one that is seen better, for most have only one.
        const seen = new Map<string, [area: number, light: number][]>();
        for (let i = 0; i < m.index.length; i += 3) {
          const [a, b, c] = m.index.subarray(i, i + 3);
          const n = at(b).sub(at(a)).cross(at(c).sub(at(a)));
          const area = n.length() / 2;
          if (area === 0 || Math.abs(n.normalize().z) < 0.9) continue;
          const colour = `${m.data!.subarray(a * 5, a * 5 + 3)}`;
          if (!seen.has(colour)) seen.set(colour, [[0, 0], [0, 0]]);
          const side = seen.get(colour)![n.z > 0 ? 1 : 0];
          side[0] += area;
          side[1] += (area * (m.data![a * 5 + 4] + m.data![b * 5 + 4] + m.data![c * 5 + 4])) / 765;
        }
        const most = Math.max(...[...seen.values()].map(([back, front]) => back[0] + front[0]));
        for (const [colour, sides] of seen) {
          if (sides[0][0] + sides[1][0] > most / 2) expect(Math.max(...sides.map(([area, light]) => light / Math.max(area, 1e-9))), `${id} ${m.name} ${colour}`).toBeGreaterThan(0.6);
        }
        if (!m.name.startsWith('prop:gate')) continue;
        for (let v = 0; v < m.nv; v++) if (Math.abs(at(v).x) < 5) expect(at(v).y, `${id} ${m.name}`).toBeGreaterThan(6);
      }
    }
  });

  it('knows what lies behind every pavement', () => {
    for (const { id } of MAPS) {
      const { sides, behind, room, lanes, pave } = open<StreetHead>(`streets/${id}.bin`).head;
      const track = trackOf(MAPS.findIndex((m) => m.id === id));
      for (const [from, to, kind] of [...sides.left, ...sides.right]) {
        expect(to, id).toBeGreaterThan(from);
        expect(behind[kind], `${id}: ${kind}`).toBeTruthy();
        expect(behind[kind].land.length).toBeLessThanOrEqual(3);
      }
      expect(room[0].length).toBe(room[1].length);
      for (const [, from, to] of lanes) {
        expect(to - from, id).toBeGreaterThan(7);
        // The ground changes half way between two samples of the road.
        for (const at of [from, to]) expect(Math.abs(((at / track.ds) % 1) - 0.5), `${id} ${at}`).toBeLessThan(0.02);
        expect(pave).toBeGreaterThan(4);
      }
    }
  });

  it('keeps side streets open and everything heavy off the road', () => {
    const heavy = { car: 0.95, hatch: 0.9, suv: 1, taxi: 1, van: 1.05, truck: 1, bus: 1.35, bus_stop: 0.8 } as Record<string, number>;
    let [streets, cars] = [0, 0];
    for (const [n, { id }] of MAPS.entries()) {
      const { head, meshes } = open<StreetHead>(`streets/${id}.bin`);
      const track = trackOf(n);
      const spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };
      streets += head.lanes.length;
      for (const [kind, x, , z, turn, , , , s] of head.fronts) {
        // The middle of its front: from its corner along our -x.
        const half = -meshes.get(`front${kind}`)!.lo[0] / 2;
        locate(track, x - Math.cos(turn) * half, z + Math.sin(turn) * half, sample(track, Math.round(s / track.ds)), spot);
        if (Math.abs(spot.d) > track.hw[spot.i] + head.pave + 4) continue;
        const inside = head.lanes.find(([side, from, to]) => side === Math.sign(spot.d) && spot.s > from && spot.s < to);
        expect(inside, `${id}: a house in the side street at ${spot.s.toFixed(0)} m`).toBeUndefined();
      }
      for (const [kind, x, , z, turn, , , s] of head.props) {
        const wide = heavy[head.kinds[kind]];
        if (!wide) continue;
        cars++;
        const i = sample(track, Math.round(s / track.ds));
        locate(track, x, z, i, spot);
        // Half of what it takes across the road, however it is turned.
        const along = Math.abs(Math.sin(turn) * track.tx[i] + Math.cos(turn) * track.tz[i]);
        const reach = along * wide + (1 - along) * wide * 2.2;
        expect(Math.abs(spot.d) - reach, `${id}: ${head.kinds[kind]} at ${s} m`).toBeGreaterThan(track.hw[spot.i] + 0.3);
      }
    }
    expect(streets).toBeGreaterThan(20);
    expect(cars).toBeGreaterThan(200);
  });
});
