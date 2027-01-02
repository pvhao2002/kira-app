import type { RoomView, SeatView } from './net/online';
import { CARS, ITEMS, KINDS, listOf, type Kind, type Look } from './shop/catalog';
import { MAPS } from './sim/maps';
import { modeOf, type Mode } from './sim/modes';

/** In place of a map number: the street is drawn by lot when the race begins. */
export const RANDOM = -1;
const SEATS = 8;
/** How likely a computer driver has bought something of a kind. */
const TASTE: Partial<Record<Kind, number>> = { who: 1, paint: 0.7, glow: 0.25 };
const NAMES = ['Tí', 'Tèo', 'Sửu', 'Bờm', 'Cuội', 'Mận', 'Bưởi', 'Ổi', 'Xoài', 'Nhãn', 'Mít', 'Na', 'Khế', 'Dừa'];

export interface Member {
  slot: number;
  name: string;
  look: Look;
  kind: 'own' | 'bot' | 'friend';
  /** This one picks the street and starts. */
  host: boolean;
  ready: boolean;
  away: boolean;
  /** Of the cup that is on. */
  points: number;
  /** Talks with the others. */
  voice: boolean;
  /** One of `TEAMS`. */
  team: number;
}

/** The room as this player sees it now. */
export interface PartyView {
  /** What friends type to come in; null while the room exists only here. */
  code: string | null;
  /** Among friends: people can talk. Strangers would learn each other's address. */
  talk: boolean;
  /** This player first. */
  members: Member[];
  /** The two teams of the next race are to be seen; against computer drivers they are drawn at the start. */
  teams: boolean;
  /** This player picks the street and starts. */
  host: boolean;
  hostName: string;
  /** No other person is here: the race is against computer drivers. */
  alone: boolean;
  /** Those the host is still waiting for. */
  waiting: Member[];
  /** Everyone is ready, the host may go on. */
  settled: boolean;
  /** The others are in a race right now. */
  busy: boolean;
  map: number;
  laps: number;
  mode: Mode;
  rain: boolean;
  /** Races that are added up, 1 for a single one, and how many of them are done. */
  cup: number;
  leg: number;
}

const anyOf = <T>(random: () => number, list: readonly T[]): T => list[Math.floor(random() * list.length)];

export function drawMap(random: () => number, before: number | null): number {
  return anyOf(random, [...MAPS.keys()].filter((i) => i !== before));
}

/** One that is driven in a few minutes, for a race that starts at once. */
export function drawShort(random: () => number, before: number | null): number {
  return anyOf(random, [...MAPS.keys()].filter((i) => i !== before && MAPS[i].city !== 'long'));
}

/** Somebody who has never been seen before, with a vehicle on that many wheels. */
export function stranger(random: () => number, except: string, wheels: 2 | 4): { name: string; look: Look } {
  const look = KINDS.map((k) => (random() < (TASTE[k] ?? 0.5) ? Math.floor(random() * listOf(k).length) : 0)) as Look;
  look[0] = anyOf(random, [...CARS.keys()].filter((i) => CARS[i].wheels === wheels));
  return { name: anyOf(random, NAMES.filter((n) => n.toLowerCase() !== except.toLowerCase())), look };
}

/**
 * Who is in the room. As long as no other person has come, seven computer drivers take the seats; they get ready one after
 * the other and stay the same until the player leaves.
 */
export class Party {
  private readonly bots: { name: string; look: Look; readyAt: number }[];

  constructor(random: () => number, now: number) {
    const any = (n: number): number => Math.floor(random() * n);
    const shuffle = <T>(list: T[]): T[] => list.map((v) => [random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
    const names = shuffle([...NAMES]);
    // Every kind of vehicle is there, and hardly anyone wears the same.
    const cars = shuffle([...CARS.keys()]);
    const wear = shuffle([...ITEMS.wear.keys()]);
    this.bots = names.slice(0, SEATS).map((name, i) => ({
      name,
      look: KINDS.map((k) => (k === 'car' ? cars[i % cars.length] : k === 'wear' ? wear[i % wear.length] : random() < (TASTE[k] ?? 0.5) ? any(ITEMS[k].length) : 0)) as Look,
      readyAt: now + 300 + i * 140 + random() * 140,
    }));
  }

  /** `points`: of the drivers, by seat, while a cup against them is on. */
  view(me: { name: string; look: Look }, room: RoomView | null, slot: number | null, now: number, points: (slot: number) => number = () => 0): PartyView {
    const seats = room?.seats ?? [];
    const alone = seats.filter((s) => s.slot !== slot).length === 0;
    const busy = room !== null && room.phase !== 'LOBBY';
    const host = room === null || room.host === slot;
    const mine = slot ?? 0;
    const own: Member = { slot: mine, name: me.name, look: me.look, kind: 'own', host, ready: host || (seats.find((s) => s.slot === slot)?.ready ?? false), away: false, points: alone ? points(mine) : (seats.find((s) => s.slot === slot)?.points ?? 0), voice: seats.find((s) => s.slot === slot)?.voice ?? false, team: seats.find((s) => s.slot === slot)?.team ?? 0 };
    let others: Member[];
    if (alone) {
      const free = Array.from({ length: SEATS }, (_, i) => i).filter((i) => i !== mine);
      const strangers = this.bots.filter((b) => b.name.toLowerCase() !== me.name.toLowerCase()).slice(0, SEATS - 1);
      others = strangers.map(({ name, look, readyAt }, i) => ({ slot: free[i], name, look, kind: 'bot', host: false, ready: now >= readyAt, away: false, points: points(free[i]), voice: false, team: 0 }));
    } else {
      const friend = ({ slot, name, look, ready, away, points: sum, voice, team }: SeatView): Member => ({ slot, name, look, kind: 'friend', host: slot === room!.host, ready: ready || slot === room!.host, away, points: sum ?? 0, voice: voice ?? false, team: team ?? 0 });
      others = seats.filter((s) => s.slot !== slot).map(friend);
    }
    const waiting = others.filter((m) => !m.ready && !m.away);
    return {
      code: room?.code ?? null, talk: room !== null && !room.open, members: [own, ...others], teams: !alone && room?.mode === 'team', host, hostName: seats.find((s) => s.slot === room?.host)?.name ?? me.name,
      alone, waiting, settled: !busy && waiting.length === 0, busy, map: room?.map ?? RANDOM, laps: room?.laps ?? 2, mode: modeOf(room?.mode).id, rain: room?.rain ?? false, cup: room?.cup ?? 1, leg: room?.leg ?? 0,
    };
  }
}
