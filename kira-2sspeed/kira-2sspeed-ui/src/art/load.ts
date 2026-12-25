import type { ModelId } from '../shop/catalog';
import type { PeopleHead } from './motion';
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

async function bytesOf(name: string, seen: (bytes: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(urlOf(name));
  if (!res.ok || !res.body) throw new Error(`Cannot load ${name}: ${res.status}`);
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, out) {
      seen(chunk.byteLength);
      out.enqueue(chunk);
    },
  });
  return new Uint8Array(await new Response(res.body.pipeThrough(count)).arrayBuffer());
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
  /** `body`, `glass` (cars only), `nam`, `nu`. */
  pack: Pack<object>;
}

export type Level = 'hi' | 'lo';
export const loadVehicle = (id: ModelId, level: Level): Promise<VehicleArt> =>
  once(`${id}.${level}`, async () => ({ pack: await read<object>(`vehicles/${id}.${level}.bin`, () => {}) }));

export type Who = 'nam' | 'nu';

export interface PeopleArt {
  pack: Pack<PeopleHead>;
  /** Colours; folds and shade. */
  colour: ImageBitmap;
  relief: ImageBitmap;
}

/** The figure of a man or a woman, with everything they can do. `shrink` halves its pictures that many times. */
export const loadPerson = (who: Who, shrink: number): Promise<PeopleArt> =>
  once(`people.${who}`, async () => {
    const [pack, colour, relief] = await Promise.all([
      read<PeopleHead>(`people/${who}.bin`, () => {}), picture(`people/${who}.webp`, () => {}, shrink), picture(`people/${who}.relief.webp`, () => {}, shrink)]);
    return { pack, colour, relief };
  });

/** Granite slabs, terrazzo tiles, concrete bricks. */
export type Paving = 'da' | 'terrazzo' | 'gach';

/** Where the pictures of road marks are: cell → u0, v0, u1, v1 and the metres across and along the road it was drawn for. */
export type Cells = Record<string, [number, number, number, number, number, number]>;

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
  light: { sun: [number, number, number]; sunCol: [number, number, number]; sky: [number, number, number]; high: [number, number, number]; fog: number; fogK: number; exposure: number };
  tint: number;
  litter: boolean;
  /** The sky holds the far bank of a river or lake. */
  bank: boolean;
  sides: { left: [number, number, string][]; right: [number, number, string][] };
  kinds: string[];
  /** Front number, x, y, z, turn, three tints (200 is none), metres along the lap. */
  fronts: number[][];
  /** Species, variant, x, y, z, turn, size, colour or 0, metres along the lap, 1 for the screen behind the houses. */
  trees: [string, number, number, number, number, number, number, number, number, number][];
  /** Kind, x, y, z, turn, size, colour, metres along the lap, rise. */
  props: number[][];
  /** Picture cell or -1 for the crowd barrier, x, y, z, turn, width, height, metres along the lap. */
  cards: number[][];
  free: [string, number, number, number, number, number][];
  marks: number[];
  /** What the pavement is laid with. */
  paving?: Paving;
}

/** Furniture and trees that every street shares, and where to find what in the picture of the road marks. */
export interface KitHead {
  marks: Cells;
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
  asphalt: ImageBitmap;
  land: ImageBitmap;
  wear: ImageBitmap;
  paving: ImageBitmap;
  roadmarks: ImageBitmap;
}

/** About 2.1 MB the first time. Shared files stay in memory; a street is let go when the next one is built. */
export async function loadStreet(id: string, detail: number, progress: Progress = () => {}): Promise<StreetArt> {
  let bytes = 0;
  const seen = (n: number): void => {
    bytes += n;
    progress(Math.min(0.98, bytes / 2_100_000));
  };
  const s = `streets/${id}`;
  const small = detail === 0 ? 1 : 0;
  /** One of the pictures that all streets share. */
  const shared = (name: string, shrink = 0): Promise<ImageBitmap> => once(`${name}${shrink}`, () => picture(`streets/${name}.webp`, seen, shrink));
  const own = read<StreetHead>(`${s}.bin`, seen);
  const [pack, kit, fronts, marks, light, dome, walls, cutouts, asphalt, land, wear, paving, roadmarks] = await Promise.all([
    own, once('kit', () => read<KitHead>('streets/kit.bin', seen)), picture(`${s}.fronts.webp`, seen, small),
    has(`${s}.marks.webp`) ? picture(`${s}.marks.webp`, seen, small) : null, picture(`${s}.light.webp`, seen), picture(`${s}.sky.webp`, seen, small), picture(`${s}.walls.webp`, seen),
    shared('cutouts', small), shared('asphalt'), shared('land'), shared('wear'), own.then((p) => shared(`paving-${p.head.paving ?? 'da'}`)), shared('roadmarks', small),
  ]);
  progress(1);
  return { pack, kit, fronts, marks, light, dome, walls, cutouts, asphalt, land, wear, paving, roadmarks };
}
