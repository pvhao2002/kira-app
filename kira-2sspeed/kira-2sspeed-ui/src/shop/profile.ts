import { SKILLS } from '../sim/bot';
import { FORM } from '../sim/form';
import { MAPS } from '../sim/maps';
import { bonusFor, medalOf } from '../sim/medals';
import { clamp } from '../sim/math';
import { PLACES } from '../sim/places';
import { TRIALS } from '../sim/trials';
import { newDaily, type Daily } from './daily';
import { noStats, TITLES, type Stats } from './deeds';
import { KINDS, listOf, type Kind, type Look } from './catalog';

export const STORE_KEY = 'kira-2sspeed:v2';
export const NAME_MAX = 16;

export type QualityChoice = 'auto' | 'thap' | 'vua' | 'cao';
/** `suc`: the computer drivers are as good as the player. */
export type Rivals = 'suc' | (typeof SKILLS)[number]['id'];

export interface Settings {
  quality: QualityChoice;
  /** 0 is silent. */
  sound: number;
  fps: boolean;
  /** A thumb turns the wheel on the screen; otherwise it presses one of two buttons. */
  wheel: boolean;
  /** Where that is, `ui/hands.ts`. */
  hands: { x: number; y: number };
  /** Tết decorations: in their season, always or never. */
  tet: 'auto' | 'on' | 'off';
  rivals: Rivals;
  /** As a driver: every passenger who calls is taken, without asking. */
  take: boolean;
  /** What a driver is called for. */
  jobs: 'all' | 'ride' | 'meal';
  /** Alone: the own fastest run drives along, see-through. */
  self: boolean;
  /** From where the road is seen, one of `VIEWS`. */
  view: number;
}

export interface Profile {
  /** Empty until the player has typed one. */
  name: string;
  coins: number;
  owned: Record<Kind, number[]>;
  look: Look;
  /** Best race time in ms at the map's usual number of laps, by map id. */
  best: Record<string, number>;
  /** Most drift points, likewise. */
  drift: Record<string, number>;
  /** Most points in the rush hour, likewise. */
  rush: Record<string, number>;
  /** The best go at each of `TRIALS`, by its id. */
  trials: Record<string, number>;
  daily: Daily;
  /** The fastest time on the street of each of the last days, by `dayOf`. */
  days: Record<string, number>;
  /** Races finished so far. */
  races: number;
  stats: Stats;
  /** Ids of `TITLES`. */
  titles: string[];
  /** Places that have been seen, by map id: numbers in `PLACES`. */
  stamps: Record<string, number[]>;
  /** How good computer drivers have to be to give this player a good race, as in `FORM`. */
  form: number;
  /** The last day the game was opened, as in `dayOf`. */
  seen: number;
  /** A random number that tells the table of the week whose row is whose. Only the service gets to see it. */
  rider: string;
  settings: Settings;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** For somebody who has raced, but nobody has written down how. */
const USED = 0.2;
const RIDER = /^[a-z0-9]{24}$/;
const newRider = (): string => Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => (n % 36).toString(36)).join('');

const blank = (): Profile => ({
  name: '',
  coins: 500,
  owned: { car: [0], paint: [0], smoke: [0], flame: [0], glow: [0], wear: [0], who: [...listOf('who').keys()] },
  look: [0, 0, 0, 0, 0, 0, 0],
  best: {},
  drift: {},
  rush: {},
  trials: {},
  daily: newDaily(),
  days: {},
  races: 0,
  stats: noStats(),
  titles: [],
  stamps: {},
  form: FORM.start,
  seen: 0,
  rider: newRider(),
  settings: { quality: 'auto', sound: 0.7, fps: false, wheel: false, hands: { x: 0, y: 0 }, tet: 'auto', rivals: 'suc', take: false, jobs: 'all', self: true, view: 0 },
});

/** Control, format and private characters, except the joiners that emoji and some scripts need. */
const INVISIBLE = /[\p{Cc}\p{Co}\p{Cs}\p{Cn}\u00ad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/gu;

/** The name as others will see it, or null when nothing usable is left. */
export function cleanName(raw: string): string | null {
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').replace(INVISIBLE, '').trim();
  const visible = name.replace(/[\u200c\u200d]/g, '');
  if (!visible || name.length > 48) return null;
  // Letters as people count them; browsers from before 2024 may count code points instead.
  const letters = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('vi').segment(name) : name;
  return [...letters].length <= NAME_MAX ? name : null;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const validIndex = (kind: Kind, v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < listOf(kind).length;

export function loadProfile(store: Store | null): Profile {
  const p = blank();
  let raw: unknown;
  try {
    raw = JSON.parse(store?.getItem(STORE_KEY) ?? 'null');
  } catch {
    return p; // blocked storage or broken JSON
  }
  if (!isObject(raw)) return p;
  if (typeof raw.name === 'string') p.name = cleanName(raw.name) ?? '';
  if (Number.isSafeInteger(raw.coins) && (raw.coins as number) >= 0) p.coins = raw.coins as number;
  if (isObject(raw.owned)) {
    for (const kind of KINDS) {
      const list = raw.owned[kind];
      if (Array.isArray(list)) p.owned[kind] = [...new Set([...p.owned[kind], ...list.filter((v) => validIndex(kind, v))])];
    }
  }
  if (Array.isArray(raw.look)) {
    const look: unknown[] = raw.look;
    KINDS.forEach((kind, i) => {
      if (p.owned[kind].includes(look[i] as number)) p.look[i] = look[i] as number;
    });
  }
  for (const key of ['best', 'drift', 'rush'] as const) {
    const list = raw[key];
    if (!isObject(list)) continue;
    for (const { id } of MAPS) {
      const v = list[id];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) p[key][id] = v;
    }
  }
  if (isObject(raw.trials)) {
    for (const { id } of TRIALS) {
      const v = raw.trials[id];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) p.trials[id] = v;
    }
  }
  const natural = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);
  if (isObject(raw.daily)) {
    const { day, done, streak, last } = raw.daily;
    p.daily = { day: natural(day), done: [0, 1, 2].map((i) => (Array.isArray(done) && Number.isFinite(done[i]) ? Math.max(0, done[i] as number) : 0)), streak: natural(streak), last: natural(last) };
  }
  p.races = natural(raw.races);
  if (isObject(raw.days)) for (const [day, ms] of Object.entries(raw.days)) if (/^\d{5}$/.test(day) && typeof ms === 'number' && ms > 0) p.days[day] = ms;
  if (isObject(raw.stats)) {
    for (const key of Object.keys(p.stats) as (keyof Stats)[]) {
      const n = raw.stats[key];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) p.stats[key] = n;
    }
  }
  if (Array.isArray(raw.titles)) {
    const had: unknown[] = raw.titles;
    p.titles = TITLES.map(({ id }) => id).filter((id) => had.includes(id));
  }
  if (isObject(raw.stamps)) {
    for (const [map, { id }] of MAPS.entries()) {
      const list = raw.stamps[id];
      if (Array.isArray(list)) p.stamps[id] = [...PLACES[map].keys()].filter((n) => list.includes(n));
    }
  }
  // Saves from before 2027 know the races only.
  if (typeof raw.form === 'number' && raw.form >= FORM.min && raw.form <= FORM.max) p.form = raw.form;
  else if (raw.form === undefined && p.races > 2) p.form = USED;
  p.seen = natural(raw.seen);
  if (typeof raw.rider === 'string' && RIDER.test(raw.rider)) p.rider = raw.rider;
  if (isObject(raw.settings)) {
    const { quality, sound, fps, wheel, hands, tet, rivals, take, jobs, self, view } = raw.settings;
    if (quality === 'thap' || quality === 'vua' || quality === 'cao') p.settings.quality = quality;
    if (typeof sound === 'number' && Number.isFinite(sound)) p.settings.sound = clamp(sound, 0, 1);
    p.settings.fps = fps === true;
    p.settings.wheel = wheel === true;
    if (isObject(hands)) {
      for (const way of ['x', 'y'] as const) {
        const far = hands[way];
        if (typeof far === 'number' && Number.isFinite(far)) p.settings.hands[way] = clamp(far, 0, 1);
      }
    }
    p.settings.take = take === true;
    p.settings.self = self !== false;
    if (view === 1 || view === 2) p.settings.view = view;
    if (jobs === 'ride' || jobs === 'meal') p.settings.jobs = jobs;
    if (tet === 'on' || tet === 'off') p.settings.tet = tet;
    const level = SKILLS.find(({ id }) => id === rivals);
    if (level) p.settings.rivals = level.id;
  }
  return p;
}

/** Of the computer drivers this player wants; null for as good as the player. */
export const skillOf = ({ settings }: Pick<Profile, 'settings'>): number | null => SKILLS.find(({ id }) => id === settings.rivals)?.skill ?? null;

/** False when the browser refuses to store it; the game goes on with the copy in memory. */
export function saveProfile(store: Store | null, p: Profile): boolean {
  try {
    if (!store) return false;
    store.setItem(STORE_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export const owns = (p: Profile, kind: Kind, index: number): boolean => p.owned[kind].includes(index);

export function equip(p: Profile, kind: Kind, index: number): boolean {
  if (!owns(p, kind, index)) return false;
  p.look[KINDS.indexOf(kind)] = index;
  return true;
}

/**
 * Buys and puts on.
 * ponytail: the wallet lives in the player's browser, so dev tools can edit it. If that ever matters, move this call
 * and `award` behind the service.
 */
export function buy(p: Profile, kind: Kind, index: number): 'ok' | 'poor' | 'owned' {
  if (owns(p, kind, index)) return 'owned';
  const item = validIndex(kind, index) ? listOf(kind)[index] : undefined;
  if (!item || p.coins < item.price) return 'poor';
  p.coins -= item.price;
  p.owned[kind].push(index);
  equip(p, kind, index);
  return 'ok';
}

const SHARE = [1, 0.8, 0.65, 0.55, 0.45, 0.4, 0.35, 0.3];

export interface Outcome {
  /** 1 to 5. */
  level: number;
  /** 1 for the winner. */
  rank: number;
  /** Laps driven compared with the map's usual number. */
  distance: number;
  online: boolean;
  finished: boolean;
}

export function reward(o: Outcome): number {
  if (!o.finished) return 20;
  const base = (100 + 30 * o.level) * clamp(o.distance, 0, 2) * (SHARE[o.rank - 1] ?? SHARE[SHARE.length - 1]);
  return Math.round(Math.round(base) * (o.online ? 1.5 : 1));
}

/** What points pay: something for everyone who gets to the finish, and not more than a race won on the hardest street. */
export const forPoints = (points: number, finished = true): number => (finished ? 20 : 0) + Math.min(380, Math.round(points / 25));

/** Whether these are the most points somebody has had on a map in that way to play. They are kept then. */
export function tops(p: Profile, board: 'drift' | 'rush', mapId: string, points: number): boolean {
  if (points <= (p[board][mapId] ?? 0)) return false;
  p[board][mapId] = points;
  return true;
}

/**
 * Pays for a race; `ms` is the time over the usual distance, null when it does not count for a best time. `medal`: a better one than
 * before, 0 for none; its `bonus` is paid on top.
 */
export function award(p: Profile, mapId: string, coins: number, ms: number | null): { record: boolean; medal: number; bonus: number } {
  p.coins += coins;
  const before = p.best[mapId] as number | undefined;
  if (ms === null || ms >= (before ?? Infinity)) return { record: false, medal: 0, bonus: 0 };
  const bonus = bonusFor(mapId, before, ms);
  p.best[mapId] = ms;
  p.coins += bonus;
  return { record: true, medal: bonus > 0 ? medalOf(mapId, ms) : 0, bonus };
}
