import { KINDS, type Look } from '../shop/catalog';
import type { Board } from '../sim/modes';
import { MAPS, trackOf } from '../sim/maps';
import { Ghost } from './ghost';

/** A finished race of one vehicle, for others to race against; described in docs/protocol.md. */
export interface Run {
  map: number;
  laps: number;
  ms: number;
  name: string;
  look: Look;
  /** Length of the road when it was driven, in centimetres. */
  road: number;
  /** What `Recorder` wrote, as text. */
  path: string;
  /** Drift points, for a run that was made for them. */
  points?: number;
}

export interface TopRow {
  name: string;
  look: Look;
  ms: number;
  /** To race against it; empty in the table of the points. */
  run: string;
  points: number;
  own: boolean;
}

export interface Top {
  /** The Monday the week began with. */
  week: string;
  rows: TopRow[];
}

const ID = /^[A-Z2-9]{8}$/;
/** Give up on a line that does not answer. */
const PATIENCE_MS = 12_000;

export function pack(bytes: Uint8Array): string {
  let text = '';
  // In pieces: a browser takes only so many arguments at once.
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

export function unpack(text: string): Uint8Array {
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array(0);
  }
}

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const looks = (v: unknown): v is Look => Array.isArray(v) && v.length === KINDS.length && v.every(whole);
const named = (v: unknown): v is string => typeof v === 'string' && v !== '';

async function ask(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`/api/${path}`, { ...init, signal: AbortSignal.timeout(PATIENCE_MS) });
}

async function send(path: string, run: Run, headers: Record<string, string> = {}): Promise<Record<string, unknown>> {
  const answer = await ask(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(run) });
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
  return (await answer.json()) as Record<string, unknown>;
}

/** The id under which others find it. */
export async function postRun(run: Run): Promise<string> {
  const { id } = await send('runs', run);
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('runs: no id');
  return id;
}

/** The id in a link or typed by hand, or null. */
export function runId(text: string): string | null {
  const id = (/thach-dau\/([^/?#\s]+)/.exec(text)?.[1] ?? text).trim().toUpperCase();
  return ID.test(id) ? id : null;
}

/** What was stored as a run, or null. */
export function runFrom(raw: unknown): Run | null {
  const r = raw as Partial<Run> | null;
  if (!r || !whole(r.map) || !MAPS[r.map] || !whole(r.laps) || r.laps < 1 || !whole(r.ms) || !whole(r.road) || !named(r.name) || !looks(r.look) || typeof r.path !== 'string') return null;
  return { map: r.map, laps: r.laps, ms: r.ms, name: r.name, look: r.look, road: r.road, path: r.path };
}

/** Null when there is none under this id any more; throws when the service does not answer. */
export async function getRun(id: string): Promise<Run | null> {
  const clean = runId(id);
  if (!clean) return null;
  const answer = await ask(`runs/${clean}`);
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`runs: ${answer.status}`);
  return runFrom(await answer.json());
}

/** False when the road was rebuilt since the run: its vehicle would drive through houses. */
export function usable(run: Run): boolean {
  const track = trackOf(run.map);
  // Browsers do not agree on the last digits of a sine.
  return Math.abs(track.length * 100 - run.road) < 50 && Ghost.of(track, unpack(run.path)) !== null;
}

/** Nobody races against points, so only the table of times has runs in it. */
const table = (board: Board): string => (board === 'race' ? 'top' : `top/${board}`);

/** The place this run gets in its table of the week, 0 for none. */
export async function postTop(run: Run, rider: string, board: Board): Promise<number> {
  const { rank } = await send(table(board), run, { 'X-Rider': rider });
  return whole(rank) ? rank : 0;
}

export async function getTop(map: number, rider: string, board: Board): Promise<Top> {
  const scored = board !== 'race';
  const answer = await ask(`${table(board)}/${map}`, { headers: { 'X-Rider': rider } });
  if (!answer.ok) throw new Error(`top: ${answer.status}`);
  const { week, rows } = (await answer.json()) as { week?: unknown; rows?: unknown };
  const good = (r: Partial<TopRow> | null): boolean => !!r && named(r.name) && looks(r.look) && whole(r.ms) && (scored ? whole(r.points) && r.points > 0 : typeof r.run === 'string' && ID.test(r.run));
  return {
    week: typeof week === 'string' ? week : '',
    rows: (Array.isArray(rows) ? (rows as TopRow[]) : []).filter(good).map(({ name, look, ms, run, points, own }) => ({ name, look, ms, run: scored ? '' : run, points: scored ? points : 0, own: own === true })),
  };
}

export type Thing = 'new' | 'visit' | 'back' | 'first' | 'race' | 'challenge' | 'accept' | 'clip';

/** One more of this happened today. That is all the service gets to know, and nobody waits for it. */
export const count = (thing: Thing): void => void ask(`count/${thing}`, { method: 'POST', keepalive: true }).catch(() => {});
