import type { ModelId } from '../shop/catalog';
import { Ahead } from './ahead';
import type { PeopleHead, WalkHead } from './motion';

export type { WalkHead } from './motion';
import { unpack, type Pack } from './unpack';

/** Every file gets a name with its hash from Vite, so browsers may keep it for good. */
const FILES = import.meta.glob<string>(['./**/*.bin', './**/*.webp'], { query: '?url', import: 'default', eager: true });

const urlOf = (name: string): string => {
  const url = FILES[`./${name}`];
  if (!url) throw new Error(`No art file ${name}`);
  return url;
};

const has = (name: string): boolean => `./${name}` in FILES;

/** Told how much of the way is done, 0 to 1. */
export type Progress = (share: number) => void;

const ahead = new Ahead(async (name) => {
  const res = await fetch(urlOf(name), { priority: 'low' });
  if (!res.ok) throw new Error(`Cannot load ${name}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
});

async function bytesOf(name: string, seen: (bytes: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const early = await ahead.coming(name);
  if (early) {
    seen(early.length);
    return early;
  }
  const res = await fetch(urlOf(name));
  if (!res.ok || !res.body) throw new Error(`Cannot load ${name}: ${res.status}`);
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, out) {
      seen(chunk.byteLength);
      out.enqueue(chunk);
    },
  });
  const bytes = new Uint8Array(await new Response(res.body.pipeThrough(count)).arrayBuffer());
  ahead.have(name);
  return bytes;
}

async function read<H>(name: string, seen: (bytes: number) => void): Promise<Pack<H>> {
  const packed = await bytesOf(name, seen);
  const plain = new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')));
  return unpack<H>(new Uint8Array(await plain.arrayBuffer()));
}

/** Pictures arrive decoded and the right way up; `shrink` halves them that many times. */
async function picture(name: string, seen: (bytes: number) => void, shrink = 0): Promise<ImageBitmap> {
  const blob = new Blob([await bytesOf(name, seen)], { type: 'image/webp' });
  const options: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' };
  if (shrink === 0) return createImageBitmap(blob, options);
  const full = await createImageBitmap(blob);
  const { width, height } = full;
  full.close();
  return createImageBitmap(blob, { ...options, resizeWidth: width >> shrink, resizeHeight: height >> shrink, resizeQuality: 'high' });
}

export const loadRoom = (): Promise<{ room: ImageBitmap; dome: ImageBitmap }> =>
  once('room', async () => {
    const [room, dome] = await Promise.all([picture('garage/room.webp', () => {}), picture('garage/dome.webp', () => {})]);
    return { room, dome };
  });

const kept = new Map<string, Promise<unknown>>();
/** Loads once; a failed load may be tried again. */
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = kept.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load();
    kept.set(key, p);
    p.catch(() => kept.delete(key));
  }
  return p;
}

export interface VehicleArt {
  /** `body`, `glass` (cars only), `shade`. */
  pack: Pack<object>;
  /** Those who were asked for, sitting on it: one mesh `rider` each. */
  riders: ReadonlyMap<Who, Pack<object>>;
}

export type Level = 'hi' | 'lo';
export async function loadVehicle(id: ModelId, level: Level, whos: readonly Who[]): Promise<VehicleArt> {
  const file = (name: string): Promise<Pack<object>> => once(`${name}.${level}`, () => read<object>(`vehicles/${name}.${level}.bin`, () => {}));
  const [pack, ...riders] = await Promise.all([file(id), ...whos.map((who) => file(`${id}.${who}`))]);
  return { pack, riders: new Map(whos.map((who, i) => [who, riders[i]])) };
}

/** Everybody in the rush hour, by the names of `STREAM`. */
export const loadTraffic = (): Promise<Pack<object>> => once('traffic', () => read<object>('vehicles/traffic.bin', () => {}));

/** The people a player can be, by the names of their files, in the order of `ITEMS.who`. */
export const WHO = ['nam', 'nu', 'khoa', 'akari', 'nem', 'singer', 'bather', 'model', 'chair', 'red', 'japan'] as const;
export type Who = (typeof WHO)[number];

export interface PeopleArt {
  pack: Pack<PeopleHead>;
  /** Colours; folds and shade. */
  colour: ImageBitmap;
  relief: ImageBitmap;
}

/** The figure of a person, with everything they can do. `shrink` halves its pictures that many times. */
export const loadPerson = (who: Who, shrink: number): Promise<PeopleArt> =>
  once(`people.${who}`, async () => {
    const [pack, colour, relief] = await Promise.all([
      read<PeopleHead>(`people/${who}.bin`, () => {}), picture(`people/${who}.webp`, () => {}, shrink), picture(`people/${who}.relief.webp`, () => {}, shrink)]);
    return { pack, colour, relief };
  });

/** How one of them moves on foot. */
export const loadWalk = (who: Who): Promise<Pack<WalkHead>> => once(`walk.${who}`, () => read<WalkHead>(`people/${who}.walk.bin`, () => {}));

/** Everybody one meets on foot: for person `i` the meshes `i:near` and `i:far` and one table for every clip, `i:name`. */
export interface PassersHead {
  joints: number;
  people: {
    name: string;
    male: 0 | 1;
    tall: number;
    /** What they wear in other colours, first the one in the picture. */
    dyes: number[];
    /** Name, frames, frames a second, metres in one round. */
    clips: [string, number, number, number][];
  }[];
}

export interface PassersArt {
  pack: Pack<PassersHead>;
  /** Alpha: how much of a spot takes the dye. */
  colour: ImageBitmap;
  /** Folds across and up, how open a spot is to the sky. */
  relief: ImageBitmap;
}

const crowd = (name: string) => (shrink: number): Promise<PassersArt> =>
  once(`crowd.${name}`, async () => {
    const [pack, colour, relief] = await Promise.all([
      read<PassersHead>(`people/${name}.bin`, () => {}), picture(`people/${name}.webp`, () => {}, shrink), picture(`people/${name}.relief.webp`, () => {}, shrink)]);
    return { pack, colour, relief };
  });

export const loadPassers = crowd('street');
/** Those of `REGULARS`. */
export const loadRegulars = crowd('still');

/**
 * The lowest metres of every front of a street once more, three times as sharp. One box a front: lower left corner and size in the
 * picture of the street, the same of the whole front in this one (what is higher than the picture shows lies outside of it), metres high it goes, metres high the front is.
 */
export interface NearHead {
  boxes: number[][];
}

export interface NearArt {
  boxes: number[][];
  picture: ImageBitmap;
}

/** Furniture and trunks for whoever stands next to them; each takes the place of the thing of that name in the kit. */
export const loadClose = (): Promise<Pack<object>> => once('close', () => read<object>('streets/kit.near.bin', () => {}));

/** Null where there are no houses to walk along. */
export async function loadNear(id: string, shrink: number): Promise<NearArt | null> {
  const s = `streets/${id}.near`;
  if (!has(`${s}.webp`)) return null;
  const [pack, image] = await Promise.all([read<NearHead>(`${s}.bin`, () => {}), picture(`${s}.webp`, () => {}, shrink)]);
  return { boxes: pack.head.boxes, picture: image };
}

/** Granite slabs, terrazzo tiles, concrete bricks. */
export type Paving = 'da' | 'terrazzo' | 'gach';

/** Where the pictures of road marks are: cell → u0, v0, u1, v1 and the metres across and along the road it was drawn for. */
export type Cells = Record<string, [number, number, number, number, number, number]>;

/** Pictures of all streets; a street needs one of the pavings. */
const SHARED = ['cutouts', 'crowd', 'crowd.relief', 'roadmarks', 'asphalt', 'land', 'wear', 'paving-da', 'paving-terrazzo', 'paving-gach'];

export interface StreetHead {
  id: string;
  night: boolean;
  rows: number;
  reach: number;
  margin: number;
  lightTop: number;
  pave: number;
  wallHigh: number;
  /** `high`: the sky some way above the roofs. */
  light: { sun: [number, number, number]; sunCol: [number, number, number]; sky: [number, number, number]; high: [number, number, number]; fog: number; fogK: number; exposure: number;
    /** Metres one sees at most, for a road that folds back on itself. */
    seen?: number };
  tint: number;
  litter: boolean;
  /** The sky holds the far bank of a river or lake. */
  bank: boolean;
  sides: { left: [number, number, string][]; right: [number, number, string][] };
  /**
   * What lies behind the pavement, by its kind in `sides`. land: up to three stretches one behind the other, [metres, what]: 2 paved, 3 bare to 3.9
   * grown, 4 asphalt; for water, how far it reaches. slope: 1 where the land stays below a road that climbs. wet: 1 for water of the colour `tone`,
   * shore: metres of rocky bank down to it, 0 for a wall. verge: 1 where there is no pavement: dust and grass begin beside the road.
   */
  behind: Record<string, { land: [number, number][]; slope: number; wet: number; shore: number; tone: number; verge?: number }>;
  /** Left and right, at even distances from the beginning to the end: how far from the middle there is room until another part of the road is nearer. */
  room: [number[], number[]];
  /** Side streets: -1 left or 1 right, from and to so many metres along the road. */
  lanes: [number, number, number][];
  /** Land that goes up and down, from hills.py: the meshes `hill:...`, and the colour of its rock. The road brings no land of its own then. */
  hills?: { rock: number } | null;
  /** Water among the hills, level sheets: middle x, y, z, turn, metres along and across, colour. */
  pools?: number[][];
  /** Everything lies in water, or it lies along the wet sides only. */
  water: 'all' | 'strips' | null;
  kinds: string[];
  /** Front number, x, y, z, turn, three tints (200 is none), metres along the lap. */
  fronts: number[][];
  /** Species, variant, x, y, z, turn, size, colour or 0, metres along the lap, 1 for the screen behind the houses, 2 in woods some way off. */
  trees: [string, number, number, number, number, number, number, number, number, number][];
  /** Kind, x, y, z, turn, size, colour, metres along the lap, rise. */
  props: number[][];
  /** Number in `Crowd.people`, or -1, -2, ... for the first, second, ... of `KitHead.strips`; x, y, z; turn; size, for a strip metres long; metres along the lap; for a strip on a slope how much higher its far end is. */
  cards: number[][];
  free: [string, number, number, number, number, number][];
  marks: number[];
  /** What the pavement is laid with. */
  paving: Paving;
}

/** The people beside the road, and where their pictures are: cells side by side, three for every pose, one from each side. */
export interface Crowd {
  across: number;
  down: number;
  /** Metres a cell is wide and high, and how much of it is below the soles. */
  wide: number;
  high: number;
  foot: number;
  /** From where they were photographed: degrees from straight ahead, positive to their right. */
  sides: [number, number, number];
  people: {
    name: string;
    /** Their first cell. */
    cell: number;
    poses: number;
    /** 1: changes the pose now and then. 0: moves all the time, between the last two poses. */
    calm: 0 | 1;
    /** 1: holds words, so never the mirror image. */
    straight: 0 | 1;
    /** What they wear in other colours, first the one in the picture. */
    dyes: number[];
  }[];
}

/** Furniture and trees that every street shares, and where to find what in the pictures of the road marks, of the people and of what is cut out. */
export interface KitHead {
  marks: Cells;
  crowd: Crowd;
  /** What runs along a road for miles, in the right half of the cut-outs: lower and upper edge there, metres long and high, 1 if it has leaves. */
  strips: [number, number, number, number, number][];
}

export interface StreetArt {
  pack: Pack<StreetHead>;
  kit: Pack<KitHead>;
  fronts: ImageBitmap;
  marks: ImageBitmap | null;
  light: ImageBitmap;
  dome: ImageBitmap;
  walls: ImageBitmap;
  cutouts: ImageBitmap;
  /** People: their colours; which way every spot faces, with what may be dyed. */
  crowd: ImageBitmap;
  relief: ImageBitmap;
  asphalt: ImageBitmap;
  land: ImageBitmap;
  wear: ImageBitmap;
  paving: ImageBitmap;
  roadmarks: ImageBitmap;
}

/** Every picture and model a race may ask for, the most telling first; `id` is null while the street is not known. */
export function filesFor(id: string | null, detail: number, who: Who = WHO[0]): string[] {
  const names = Object.keys(FILES).map((path) => path.slice(2));
  // Who else is in the race shows only then.
  const vehicles = (level: Level): string[] => names.filter((n) => {
    const [, rider, end] = /^vehicles\/[^.]+\.(?:([^.]+)\.)?(hi|lo)\.bin$/.exec(n) ?? [];
    return end === level && (!rider || rider === who);
  });
  return [
    ...(id ? [`streets/${id}.bin`, ...names.filter((n) => n.startsWith(`streets/${id}.`) && n.endsWith('.webp') && !n.includes('.near.'))] : []),
    'streets/kit.bin', ...SHARED.map((n) => `streets/${n}.webp`), ...vehicles('lo'),
    ...(id && detail === 2 ? vehicles('hi') : []),
  ];
}

/** Has them fetched in quiet moments. Not for people who save data. */
export function fetchAhead(id: string | null, detail: number, who: Who): void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (!connection?.saveData) ahead.want(filesFor(id, detail, who));
}

/** A race loads now and asks for its files itself. */
export const stopAhead = (): void => ahead.stop();

/** About 3 MB the first time. Shared files stay in memory; a street is let go when the next one is built. */
export async function loadStreet(id: string, detail: number, progress: Progress = () => {}): Promise<StreetArt> {
  let bytes = 0;
  const seen = (n: number): void => {
    bytes += n;
    progress(Math.min(0.98, bytes / 3_000_000));
  };
  const s = `streets/${id}`;
  const small = detail === 0 ? 1 : 0;
  /** One of the pictures that all streets share. */
  const shared = (name: string, shrink = 0): Promise<ImageBitmap> => once(`${name}${shrink}`, () => picture(`streets/${name}.webp`, seen, shrink));
  const own = read<StreetHead>(`${s}.bin`, seen);
  const [pack, kit, fronts, marks, light, dome, walls, cutouts, crowd, relief, asphalt, land, wear, paving, roadmarks] = await Promise.all([
    own, once('kit', () => read<KitHead>('streets/kit.bin', seen)), picture(`${s}.fronts.webp`, seen, small),
    has(`${s}.marks.webp`) ? picture(`${s}.marks.webp`, seen, small) : null, picture(`${s}.light.webp`, seen), picture(`${s}.sky.webp`, seen, small), picture(`${s}.walls.webp`, seen),
    shared('cutouts', small), shared('crowd', small), shared('crowd.relief', small), shared('asphalt'), shared('land'), shared('wear'), own.then((p) => shared(`paving-${p.head.paving}`)), shared('roadmarks', small),
  ]);
  progress(1);
  return { pack, kit, fronts, marks, light, dome, walls, cutouts, crowd, relief, asphalt, land, wear, paving, roadmarks };
}
