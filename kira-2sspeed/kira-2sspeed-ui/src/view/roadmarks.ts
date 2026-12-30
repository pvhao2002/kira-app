import { BufferAttribute, BufferGeometry } from 'three';
import type { Cells, StreetHead } from '../art/load';
import { clamp, lerp, rng } from '../sim/math';
import { locate, metres, sample, type MapDef, type Paint, type Spot, type Track } from '../sim/track';
import { LANES } from './materials';
import { footing, inLane, KERB, kindAt, PAVED } from './pavement';

/** Something flat on the road or the pavement: one cell of the picture `art/roadmarks.py` draws. */
export interface Mark {
  cell: string;
  /** Its middle: metres along the road and right of the centre line. */
  s: number;
  d: number;
  /** Metres across and along the road, before it is turned. A negative width mirrors it. */
  w: number;
  l: number;
  /** Turned to the left by so many radians. */
  turn: number;
  /** Colour it is multiplied with; how much of it is left, 0 to 1. */
  tint: number;
  strength: number;
}

export interface Bend {
  /** Metres along the road; behind the end of a lap `to` goes on counting. */
  from: number;
  to: number;
  /** Radians, positive to the left. */
  turn: number;
}

const WHITE = 0xffffff;
const YELLOW = 0xffcf5e;
/** Middle of a zebra crossing to the stop line before it. The shader ends all lines along the road 3.4 m from the middle. */
const STOP = 3.9;

export const paintOf = (map: MapDef, share: number): Paint => {
  let now: Paint = 'two';
  for (const [from, paint] of map.lines ?? []) if (share >= from) now = paint;
  return now;
};

const oneWay = (paint: Paint): boolean => paint === 'one' || paint === 'fast';

/** Middles of the lanes, metres right of the centre line. The shader `ground` draws the lines between them by the same rule. */
export function lanesOn(paint: Paint, hw: number): number[] {
  if (oneWay(paint)) {
    const n = Math.max(2, Math.round((2 * (hw - 0.55)) / 3.6));
    const w = (2 * (hw - 0.55)) / n;
    return Array.from({ length: n }, (_, i) => -(hw - 0.55) + (i + 0.5) * w);
  }
  const n = hw < LANES[0] ? 1 : hw < LANES[1] ? 2 : 3;
  return Array.from({ length: 2 * n }, (_, i) => ((i - n + 0.5) * hw) / n);
}

/** Bends sharper than 95 m that turn the road by more than 20 degrees. */
export function bendsOf(t: Track): Bend[] {
  const on = (i: number): boolean => Math.abs(t.k[sample(t, i)]) > 1 / 95;
  let first = 0;
  while (!t.open && first < t.n && on(first)) first++;
  const out: Bend[] = [];
  for (let i = first; i < first + t.n; i++) {
    if (!on(i) || (t.open && i >= t.n)) continue;
    const side = Math.sign(t.k[sample(t, i)]);
    let j = i;
    let turn = 0;
    while (j < first + t.n && on(j) && Math.sign(t.k[sample(t, j)]) === side) turn += t.k[sample(t, j++)] * t.ds;
    if (Math.abs(turn) > 0.35) out.push({ from: i * t.ds, to: j * t.ds, turn });
    i = j - 1;
  }
  return out;
}

/** How far from a bend its crossing may stand: a U-turn swings out to the other side first, and the crossing waits before that. */
const swing = (b: Bend): number => (Math.abs(b.turn) > Math.PI ? 44 : 8);

const nearestStart = (t: Track, s: number): number => (t.open ? s - t.start : s > t.length / 2 ? s - t.length : s);

/** Metres to the finish line of a road that ends. The one of a loop is its start line. */
const toFinish = (t: Track, s: number): number => (t.open ? Math.abs(s - t.start - t.span) : Infinity);

/** Metres between two places, the short way. */
const apart = (t: Track, a: number, b: number): number => {
  const q = Math.abs(metres(t, a) - metres(t, b));
  return t.open ? q : Math.min(q, t.length - q);
};

/** Middles of the zebra crossings: on both sides of a junction, which is where the race turns, and here and there on long straights. */
export function crossingsOf(t: Track, map: MapDef): number[] {
  const out: number[] = [];
  const bends = bendsOf(t);
  const fits = (s: number, room: number): boolean => {
    if ((t.open && (s < 30 || s > t.length - 30)) || toFinish(t, s) < 20) return false;
    const off = nearestStart(t, s);
    if (off > -26 && off < 40) return false;
    if (['bare', 'fast', 'pass'].includes(paintOf(map, metres(t, s) / t.length))) return false;
    if (t.pads.some((p) => apart(t, p.s, s) < p.hl + 12)) return false;
    for (let q = -4; q <= 4; q += 2) if (Math.abs(t.k[sample(t, Math.round((s + q) / t.ds))]) > 1 / 80) return false;
    return out.every((o) => apart(t, o, s) > room);
  };
  for (const b of bends) {
    if (Math.abs(b.turn) < 0.6) continue;
    for (const way of [-1, 1]) {
      for (let off = 8; off <= swing(b); off += 4) {
        const s = way < 0 ? b.from - off : b.to + off;
        if (!fits(s, 42)) continue;
        out.push(metres(t, s));
        break;
      }
    }
  }
  for (let s = 0; s < t.length; s += 10) if (fits(s, 170) && bends.every((b) => apart(t, b.from, s) > 60 && apart(t, b.to, s) > 60)) out.push(s);
  return out.sort((a, b) => a - b);
}

/** Everything that lies on the road, from the bottom to the top. The same road and seed give the same marks on every machine. */
export function roadMarks(t: Track, map: MapDef, seed: number): Mark[] {
  const random = rng(seed);
  const between = (a: number, b: number): number => a + (b - a) * random();
  const some = (share: number): boolean => random() < share;
  const layers: Mark[][] = [[], [], [], []];
  const [ground, paint, iron, dirt] = layers;
  const hwAt = (s: number): number => t.hw[sample(t, Math.round(s / t.ds))];
  const paintAt = (s: number): Paint => paintOf(map, metres(t, s) / t.length);
  const bends = bendsOf(t);
  const crossings = crossingsOf(t, map);
  const on = (s: number, l: number): boolean => !t.open || (s - l / 2 > 0.5 && s + l / 2 < t.length - 0.5);
  const lay = (layer: Mark[], cell: string, s: number, d: number, w: number, l: number, turn = 0, tint = WHITE, strength = 1): void => {
    if (!on(s, l * Math.abs(Math.cos(turn)) + Math.abs(w * Math.sin(turn)))) return;
    layer.push({ cell, s: metres(t, s), d, w, l, turn, tint, strength });
  };
  /** Keeps something of half width `half` on the road. */
  const inside = (s: number, d: number, half: number): number => {
    const most = Math.min(hwAt(s - 5), hwAt(s), hwAt(s + 5)) - half - 0.2;
    return clamp(d, -most, most);
  };
  /** Paint keeps clear of the start, the finish and the boost pads. */
  const clear = (s: number, d: number, half: number, long: number): boolean => {
    const off = nearestStart(t, metres(t, s));
    return (off < -16 - long || off > 13 + long) && toFinish(t, s) > 5 + long && !t.pads.some((p) => apart(t, p.s, s) < p.hl + long + 2 && Math.abs(d - p.d) < p.hw + half + 0.2);
  };
  /** Whether the road is straight at s, or all the way from s to `to`. */
  const steady = (s: number, to = s): boolean => {
    const n = Math.ceil(Math.abs(to - s) / 4);
    for (let i = 0; i <= n; i++) if (Math.abs(t.k[sample(t, Math.round((s + ((to - s) * i) / (n || 1)) / t.ds))]) > 1 / 140) return false;
    return true;
  };
  /** A line across the road from d0 to d1. */
  const across = (layer: Mark[], cell: string, s: number, d0: number, d1: number, thick: number, tint = WHITE, strength = 1): void => {
    const n = Math.max(1, Math.round((d1 - d0) / 3.4));
    for (let i = 0; i < n; i++) lay(layer, cell, s, d0 + ((i + 0.5) * (d1 - d0)) / n, thick, (d1 - d0) / n, some(0.5) ? Math.PI / 2 : -Math.PI / 2, tint, strength);
  };

  // --- wear: patches, trenches, cracks, seams
  for (let s = between(5, 40); s < t.length; s += between(16, 62)) {
    const [w, l] = [between(1.2, 2.7), between(1.6, 4.6)];
    lay(ground, some(0.5) ? 'patch' : 'worn', s, inside(s, between(-1, 1) * hwAt(s), w / 2 + 0.2), w, l, between(-0.03, 0.03), WHITE, between(0.75, 1));
  }
  for (let s = between(20, 90); s < t.length; s += between(90, 210)) {
    const n = Math.round(between(5, 17));
    const d = inside(s, between(-1, 1) * (hwAt(s) - 1.5), 0.7);
    for (let i = 0; i < n; i++, s += 5.1) if (Math.abs(d) < Math.min(hwAt(s - 3), hwAt(s + 3)) - 0.7) lay(ground, 'trench', s, d, 1.1, 5.1);
    // From its end over to the nearer kerb.
    const edge = Math.sign(d || 1) * (hwAt(s) - 0.1);
    if (Math.abs(edge - d) > 1.5) lay(ground, 'trench', s - 3.1, (d + edge) / 2, 0.95, Math.abs(edge - d), Math.PI / 2);
  }
  for (let s = between(10, 60); s < t.length; s += between(26, 80)) lay(ground, 'seal', s, inside(s, between(-1, 1) * hwAt(s), 1.4), (some(0.5) ? 1 : -1) * between(1.7, 2.5), between(3.4, 5), between(-0.1, 0.1), WHITE, between(0.7, 1));
  for (let s = between(10, 60); s < t.length; s += between(38, 110)) lay(ground, 'crackle', s, inside(s, between(-1, 1) * hwAt(s), 1.8), between(1.8, 3), between(1.8, 3.4), between(0, 6.28) > 3 ? 0 : Math.PI, WHITE, between(0.6, 1));
  for (let s = between(30, 80); s < t.length; s += between(60, 130)) across(ground, 'seam', s, -hwAt(s) + 0.05, hwAt(s) - 0.05, 0.12, WHITE, 0.8);
  for (const side of [-1, 1]) {
    for (let s = between(0, 9), left = 0; s < t.length; s += 4.6) {
      if (--left < 0) {
        s += between(10, 52);
        left = Math.round(between(2, 8));
      }
      lay(ground, 'sand', s, side * (Math.min(hwAt(s - 2.4), hwAt(s + 2.4)) - 0.03), side * 0.86, 4.6, 0, WHITE, between(0.55, 1));
    }
  }

  // --- paint
  for (const c of crossings) {
    const hw = hwAt(c);
    const style = paintAt(c);
    const most = hw - 0.95;
    const bars = Math.round((2 * most) / 1.0);
    for (let i = 0; i <= bars; i++) lay(paint, 'bar', c, -most + (i * 2 * most) / bars, 0.45, 3.4, some(0.5) ? 0 : Math.PI, WHITE, between(0.82, 1));
    for (const way of style === 'one' ? [1] : [1, -1]) {
      const stop = c - way * STOP;
      across(paint, 'bar', stop, ...((style === 'one' ? [-hw + 0.65, hw - 0.65] : way > 0 ? [0.3, hw - 0.65] : [-hw + 0.65, -0.3]) as [number, number]), 0.40);
      const lanes = lanesOn(style, hw).filter((d) => style === 'one' || d * way > 0);
      /** The bend behind this crossing, as those see it who drive this way. */
      const next = bends.find((b) => apart(t, way > 0 ? b.from : b.to, c) < swing(b) + 6 && Math.abs(b.turn) > 0.6 && apart(t, (b.from + b.to) / 2, c + way * 14) < apart(t, (b.from + b.to) / 2, c - way * 14));
      const left = next ? next.turn * way > 0 : false;
      const inner = lanes.reduce((a, d) => ((left ? d * way < a * way : d * way > a * way) ? d : a), lanes[0]);
      for (const back of [12.5, 41]) {
        const s = c - way * back;
        if (!steady(s - way * 4, c - way * 6) || Math.abs(hwAt(s) - hw) > 0.8 || crossings.some((q) => q !== c && apart(t, q, s) < 10)) continue;
        for (const d of lanes) {
          if (!clear(s, d, 1.1, 3)) continue;
          const cell = !next ? 'arrow' : d === inner ? 'arrowLeft' : lanes.length > 1 ? 'arrowBoth' : 'arrowLeft';
          const mirrored = next && !left ? -1 : 1;
          const w = cell === 'arrow' ? 1.35 : 1.95 * mirrored;
          // The stem of a turning arrow stands off the middle of its picture.
          lay(paint, cell, s, d - (cell === 'arrow' ? 0 : 0.4 * mirrored * way), w, 5.2, way > 0 ? 0 : Math.PI, WHITE, between(0.8, 1));
        }
        const wide = Math.min(...lanes.map((d) => Math.abs(d - lanes[0])).filter(Boolean), hw);
        if (back > 20 && way > 0 && some(0.55) && steady(s - 20, s) && clear(s - 17, hw / 2, hw / 2, 4) && wide > 3.2) for (const d of lanes) lay(paint, 'slow', s - 17, d, Math.min(2.9, wide - 0.7), 4.4, 0, WHITE, between(0.75, 0.95));
      }
      // Ribs that make tyres hum before a crossing.
      const ribs = c - way * 24;
      if (some(0.6) && steady(ribs - way * 4, ribs) && clear(ribs, hw / 2, hw / 2, 4)) {
        const tint = some(0.5) ? YELLOW : WHITE;
        const [d0, d1] = style === 'one' ? [-hw + 0.75, hw - 0.75] : way > 0 ? [0.35, hw - 0.75] : [-hw + 0.75, -0.35];
        for (let i = 0; i < 6; i++) across(paint, 'bar', ribs - way * i * 0.62, d0, d1, 0.2, tint, 0.92);
      }
    }
  }
  // What a lane is for, on roads where everybody goes the same way.
  for (let s = 90; s < t.length - 60; s += 230) {
    if (!oneWay(paintAt(s)) || !steady(s) || crossings.some((c) => apart(t, c, s) < 24)) continue;
    const lanes = lanesOn('one', hwAt(s));
    if (paintAt(s) === 'fast' && steady(s + 90)) for (const d of lanes) if (clear(s + 90, d, 0.8, 3)) lay(paint, 'arrow', s + 90, d, 1.35, 5.2, 0, WHITE, between(0.8, 1));
    lanes.forEach((d, i) => {
      if (clear(s, d, 1.5, 3)) lay(paint, i === lanes.length - 1 ? 'moto' : i === 0 ? 'fifty' : 'car', s, d, i === lanes.length - 1 ? 2.6 : 1.9, i === 0 ? 2.8 : 2.2, 0, WHITE, between(0.75, 0.95));
    });
  }

  // --- iron
  for (let s = between(8, 30), side = 1; s < t.length; s += between(22, 50), side = -side) {
    const cell = some(0.6) ? 'cover' : 'hatch';
    if (paintAt(s) !== 'pass') lay(iron, cell, s, inside(s, side * hwAt(s) * between(0.28, 0.78), 0.9), 1.3, 1.3, between(-0.25, 0.25));
  }
  for (const side of [-1, 1]) for (let s = between(4, 24); s < t.length; s += between(21, 30)) lay(iron, 'grate', s, side * (Math.min(hwAt(s - 1), hwAt(s), hwAt(s + 1)) + 0.2), 0.4, 0.78);

  // --- dirt on top of everything
  for (let s = between(4, 20); s < t.length; s += between(9, 34)) {
    const lanes = lanesOn(paintAt(s), hwAt(s));
    lay(dirt, 'oil', s, inside(s, lanes[Math.floor(random() * lanes.length)] + between(-0.4, 0.4), 0.6), between(0.5, 1.1), between(0.9, 2.2), between(-0.2, 0.2), WHITE, between(0.5, 1));
  }
  for (const c of crossings) for (const d of lanesOn(paintAt(c), hwAt(c))) if (d > 0 && some(0.8)) lay(dirt, 'oil', c - STOP - between(2, 6), d + between(-0.3, 0.3), 0.9, 2, 0, WHITE, 0.9);
  for (const b of bends) {
    if (Math.abs(b.turn) < 0.6) continue;
    const pairs = Math.round(between(3, 6));
    for (let i = 0; i < pairs; i++) {
      const s = some(0.6) ? b.from - between(-4, 20) : between(b.from, b.to + 8);
      const l = between(6.5, 12);
      const turn = Math.sign(b.turn) * between(0.01, 0.07);
      const half = 0.95 + (l / 2) * Math.abs(turn);
      const d = inside(s, between(-1, 1) * hwAt(s) * 0.85, half + 0.3);
      const strength = between(0.45, 1);
      const car = some(0.65);
      for (const side of car ? [-0.74, 0.74] : [0]) lay(dirt, 'skid', s + side * 0.4, d + side, car ? 0.24 : 0.15, l, turn, WHITE, strength);
    }
  }
  return layers.flat();
}

/** Trees that stand in an opening of the pavement; bushes grow in their beds. */
const ROOTED = (kind: string): boolean => kind !== 'bui';

/** Metres across and along of the shadow under a parked car. */
const UNDER: Record<string, [number, number]> = { car: [2.1, 4.9], hatch: [2, 4.2], suv: [2.2, 5], taxi: [2.2, 5], van: [2.3, 6.1], truck: [2.2, 5.9], bus: [2.9, 9.6], banh_mi: [1.7, 0.9], coconuts: [2, 1] };

/** What lies on the pavement because of what stands there: shadows of people, which the baked light does not know, openings for trees, leaves, covers. */
export function underfoot(t: Track, head: StreetHead, tables: { propLight?: ArrayLike<number> }, seed: number): Mark[] {
  const random = rng(seed * 31 + 5);
  const between = (a: number, b: number): number => a + (b - a) * random();
  const spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };
  const place = (x: number, z: number, s: number): { s: number; d: number; i: number } => {
    spot.i = sample(t, Math.round(s / t.ds));
    locate(t, x, z, spot.i, spot);
    return { s: metres(t, spot.s), d: spot.d, i: spot.i };
  };
  /** The way a direction on the map points, as seen from the road: 0 along it, positive to the left. */
  const bearing = (i: number, x: number, z: number): number => Math.atan2(x * t.tz[i] - z * t.tx[i], x * t.tx[i] + z * t.tz[i]);
  const out: Mark[] = [];
  const add = (cell: string, s: number, d: number, w: number, l: number, turn: number, strength: number, tint = WHITE): void => {
    if (!t.open || (s - l > 0 && s + l < t.length)) out.push({ cell, s: metres(t, s), d, w, l, turn, tint, strength });
  };
  const paved = (i: number, s: number, d: number, half: number): boolean =>
    Math.abs(d) - half > t.hw[i] + KERB && Math.abs(d) + half < t.hw[i] + head.pave + 0.4 && !head.behind[kindAt(head, d, s / t.length)]?.verge;

  const wells: { s: number; d: number }[] = [];
  for (const [kind, , x, , z, , , , s, back] of head.trees) {
    if (back || !ROOTED(kind)) continue;
    const at = place(x, z, s);
    if (!paved(at.i, at.s, at.d, 0.68)) continue;
    add('well', at.s, at.d, 1.32, 1.32, 0, 1);
    wells.push(at);
    // Leaves gather around it and in the gutter.
    if (random() < 0.55) add(head.litter || random() < 0.3 ? 'dry' : 'leaves', at.s + between(-1.8, 1.8), at.d + Math.sign(at.d) * between(-0.7, 1.6), 1.8, 1.8, between(-3.1, 3.1), between(0.75, 1));
  }
  // Covers over drains and meters in front of the houses.
  for (const side of [-1, 1]) {
    for (let s = between(3, 12); s < t.length - 3; s += between(6, 17)) {
      if (inLane(head, side, s)) continue;
      const i = sample(t, Math.round(s / t.ds));
      if (kindAt(head, side, s / t.length) !== 'houses') continue;
      const d = side * (t.hw[i] + between(1.1, head.pave - 0.45));
      if (wells.some((q) => Math.abs(q.s - s) < 1.3 && Math.abs(q.d - d) < 1.3)) continue;
      add('lid', s, d, 0.72, 0.72, 0, 1);
    }
  }
  head.props.forEach(([kind, x, , z, turn, k, , s]) => {
    const name = head.kinds[kind];
    const [w, l] = name.startsWith('parked') ? [0.85, 2.15] : (UNDER[name] ?? [0, 0]);
    if (!w) return;
    const at = place(x, z, s);
    add('blob', at.s, at.d, w * k, l * k, bearing(at.i, Math.sin(turn), Math.cos(turn)), 0.8);
  });
  const [sx, sy, sz] = head.light.sun;
  const flat = Math.hypot(sx, sz);
  head.cards.forEach(([who, x, , z, , size, s], i) => {
    if (who < 0) return;
    const at = place(x, z, s);
    add('blob', at.s, at.d, 0.84 * size, 0.84 * size, 0, 0.8);
    const sun = tables.propLight?.[(head.props.length + i) * 2] ?? 0;
    if (sun < 60 || sy <= 0 || head.night) return;
    // As long as the sun is low, but not up the walls of the houses.
    const turn = bearing(at.i, -sx / flat, -sz / flat);
    const room = (t.hw[at.i] + head.pave - Math.abs(at.d)) / Math.max(1e-3, -Math.sin(turn) * Math.sign(at.d));
    const l = Math.min((1.76 * size * flat) / sy, 5.5, room > 0 ? Math.max(room, 0.8) : Infinity);
    add('shade', at.s + (l / 2) * Math.cos(turn), at.d - (l / 2) * Math.sin(turn), 0.84 * size, l, turn, (0.72 * sun) / 255);
  });
  return out;
}

const LIFT = 0.012;

/** One mesh of all marks, cut where the road bends and at the kerb. Attribute `road`: metres along and to the right, for the picture of the light. */
export function layMarks(t: Track, marks: Mark[], cells: Cells, head: Pick<StreetHead, 'lanes'> = { lanes: [] }): BufferGeometry {
  const P: number[] = [];
  const UV: number[] = [];
  const R: number[] = [];
  const C: number[] = [];
  const index: number[] = [];
  /** How far the kerb is from the middle of the road at s. */
  const kerbAt = (s: number): number => t.hw[sample(t, Math.round(s / t.ds))] + KERB;
  for (const m of marks) {
    const cell = cells[m.cell];
    if (!cell) throw new Error(`No picture of ${m.cell}`);
    const [u0, v0, u1, v1] = cell;
    const [cos, sin] = [Math.cos(m.turn), Math.sin(m.turn)];
    const half = m.l / 2;
    const wide = Math.abs(m.w) / 2;
    /** Cuts across it: metres from its middle on its left and on its right edge, and how high it lies there. */
    const rows: { b: [number, number]; high: number }[] = [];
    const kerb = kerbAt(m.s);
    if (Math.abs(sin) < 0.3) {
      // It lies along the road: cut where the samples of the road are.
      const high = Math.abs(m.d) > kerb + 0.02 ? footing(head, Math.sign(m.d), metres(t, m.s)) : 0;
      const [a, b] = [m.s - half * Math.abs(cos), m.s + half * Math.abs(cos)];
      rows.push({ b: [-half, -half], high });
      const cuts: number[] = [];
      for (let i = Math.ceil(a / t.ds + 0.05); i * t.ds < b - 0.05 * t.ds; i++) cuts.push((i * t.ds - m.s) / cos);
      for (const q of cuts.sort((x, y) => x - y)) rows.push({ b: [q, q], high });
      rows.push({ b: [half, half], high });
    } else {
      // It lies across: down or up the kerb where it meets one.
      const ends = [m.d + half * sin, m.d - half * sin];
      const over = (d: number): boolean => Math.abs(d) > kerb + 0.02;
      rows.push({ b: [-half, -half], high: over(ends[0]) ? PAVED : 0 });
      if (over(ends[0]) !== over(ends[1]) || (over(ends[0]) && ends[0] * ends[1] < 0)) {
        const edges = [-kerb, kerb].map((e) => [-1, 1].map((side) => clamp((m.d + side * wide * cos - e) / sin, -half, half)) as [number, number]).sort((x, y) => x[0] - y[0]);
        let high = rows[0].high;
        for (const b of edges) {
          if (Math.abs(b[0] + b[1]) > 2 * half - 0.02) continue;
          rows.push({ b, high }, { b, high: PAVED - high });
          high = PAVED - high;
        }
      }
      rows.push({ b: [half, half], high: over(ends[1]) ? PAVED : 0 });
    }
    const first = P.length / 3;
    for (const row of rows) {
      for (const side of [-1, 1]) {
        const a = side * wide;
        const b = row.b[side < 0 ? 0 : 1];
        const s = m.s + b * cos + a * sin;
        const d = m.d + a * cos - b * sin;
        const at = metres(t, s) / t.ds;
        const i = Math.min(Math.floor(at), t.n - 1);
        const j = sample(t, i + 1);
        const f = at - i;
        const x = lerp(t.x[i] - t.tz[i] * d, t.x[j] - t.tz[j] * d, f);
        const z = lerp(t.z[i] + t.tx[i] * d, t.z[j] + t.tx[j] * d, f);
        P.push(x, lerp(t.y[i], t.y[j], f) + row.high + LIFT, z);
        UV.push(side * m.w < 0 ? u0 : u1, lerp(v0, v1, (b + half) / m.l));
        R.push(s, d);
        C.push((m.tint >> 16) & 255, (m.tint >> 8) & 255, m.tint & 255, Math.round(m.strength * 255));
      }
    }
    for (let r = 0; r + 1 < rows.length; r++) {
      const q = first + r * 2;
      index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(UV), 2));
  g.setAttribute('road', new BufferAttribute(new Float32Array(R), 2));
  g.setAttribute('paint', new BufferAttribute(new Uint8Array(C), 4, true));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
