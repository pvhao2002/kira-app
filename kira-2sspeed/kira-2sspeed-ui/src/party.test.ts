import { describe, expect, it } from 'vitest';
import type { RoomView, SeatView } from './net/online';
import { CARS, KINDS, listOf, type Look } from './shop/catalog';
import { drawMap, drawShort, Party, RANDOM } from './party';
import { MAPS } from './sim/maps';
import { rng } from './sim/math';

const LOOK: Look = [1, 2, 0, 0, 0, 3, 1];
const me = { name: 'Hào', look: LOOK };
const seat = (slot: number, name: string, over: Partial<SeatView> = {}): SeatView => ({ slot, name, look: [0, 0, 0, 0, 0, 0, 0], ready: false, racing: false, away: false, points: 0, ...over });
const room = (seats: SeatView[], over: Partial<RoomView> = {}): RoomView => ({ code: 'K7QXZ', open: false, map: RANDOM, laps: 2, mode: 'race', rain: false, cup: 1, leg: 0, phase: 'LOBBY', host: seats[0].slot, seats, ...over });

describe('a room of your own', () => {
  it('is full of computer drivers, each with a name of its own, and every kind of vehicle is there', () => {
    const party = new Party(rng(1), 0);
    const { members, host, code } = party.view(me, null, null, 0);
    expect(members).toHaveLength(8);
    expect(members[0]).toMatchObject({ name: 'Hào', look: LOOK, kind: 'own', slot: 0 });
    expect(members.slice(1).every((m) => m.kind === 'bot')).toBe(true);
    expect(new Set(members.map((m) => m.name)).size).toBe(8);
    expect(new Set(members.map((m) => m.slot)).size).toBe(8);
    expect(new Set(members.slice(1).map((m) => m.look[0])).size).toBe(CARS.length);
    for (const m of members) m.look.forEach((v, k) => expect(v).toBeLessThan(listOf(KINDS[k]).length));
    expect(host).toBe(true);
    expect(code).toBeNull();
  });

  it('fills up with ready drivers one by one within a second and a half, then the race can be set up', () => {
    const party = new Party(rng(2), 1000);
    const waiting = (t: number): number => party.view(me, null, null, t).waiting.length;
    expect(waiting(1000)).toBe(7);
    expect(party.view(me, null, null, 1000).settled).toBe(false);
    const half = waiting(1800);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(7);
    expect(waiting(2500)).toBe(0);
    expect(party.view(me, null, null, 2500).settled).toBe(true);
    // The player is the one who decides, so nobody waits for them.
    expect(party.view(me, null, null, 4000).members[0].ready).toBe(true);
  });

  it('keeps the same drivers from race to race', () => {
    const party = new Party(rng(3), 0);
    const names = (t: number): string[] => party.view(me, null, null, t).members.map((m) => m.name);
    expect(names(90_000)).toEqual(names(0));
  });

  it('never gives a driver the name of the player', () => {
    for (let i = 0; i < 40; i++) {
      const { members } = new Party(rng(i), 0).view({ ...me, name: 'tí' }, null, null, 0);
      expect(members.slice(1).some((m) => m.name.toLowerCase() === 'tí')).toBe(false);
    }
  });
});

describe('two teams', () => {
  it('are to be seen among friends who are going to race that way', () => {
    const party = new Party(rng(1), 0);
    const seats = [seat(0, 'Tâm'), seat(1, 'Hào', { team: 1 })];
    const view = party.view(me, room(seats, { mode: 'team' }), 1, 9000);
    expect(view.teams).toBe(true);
    expect(view.members.map((m) => m.team)).toEqual([1, 0]);
    expect(party.view(me, room(seats), 1, 9000).teams).toBe(false);
    expect(party.view(me, room([seats[1]], { mode: 'team' }), 1, 9000).teams).toBe(false);
  });
});

describe('a cup', () => {
  it('shows what everybody has: from the service among friends, counted here against the computer', () => {
    const party = new Party(rng(1), 0);
    const friends = party.view(me, room([seat(0, 'Tâm', { points: 10 }), seat(1, 'Hào', { points: 8 })], { cup: 3, leg: 1 }), 1, 9000, () => 99);
    expect(friends).toMatchObject({ cup: 3, leg: 1 });
    expect(friends.members.map((m) => m.points)).toEqual([8, 10]);
    const alone = party.view(me, null, null, 9000, (slot) => slot * 2);
    expect(alone.members.map((m) => m.points)).toEqual(alone.members.map((m) => m.slot * 2));
  });
});

describe('a room others can enter', () => {
  it('is played the way the host has chosen', () => {
    const v = new Party(rng(1), 0).view(me, room([seat(0, 'Tâm'), seat(1, 'Hào')], { mode: 'knock', rain: true }), 1, 9000);
    expect(v).toMatchObject({ mode: 'knock', rain: true });
  });

  it('still has the computer drivers while nobody has come', () => {
    const v = new Party(rng(1), 0).view(me, room([seat(4, 'Hào')]), 4, 9000);
    expect(v.code).toBe('K7QXZ');
    expect(v.members).toHaveLength(8);
    expect(v.alone).toBe(true);
    expect(v.settled).toBe(true);
    expect(new Set(v.members.map((m) => m.slot)).size).toBe(8);
  });

  it('sends the computer drivers home when a friend sits down', () => {
    const v = new Party(rng(1), 0).view(me, room([seat(0, 'Hào'), seat(3, 'Bảo Trâm')]), 0, 9000);
    expect(v.members.map((m) => [m.name, m.kind])).toEqual([['Hào', 'own'], ['Bảo Trâm', 'friend']]);
    expect(v.alone).toBe(false);
    expect(v.settled).toBe(false);
    expect(v.waiting.map((m) => m.name)).toEqual(['Bảo Trâm']);
  });

  it('is settled when everyone but the host is ready; whoever lost the line is not waited for', () => {
    const seats = [seat(0, 'Hào'), seat(1, 'Tâm', { ready: true }), seat(2, 'Vy', { away: true })];
    const v = new Party(rng(1), 0).view(me, room(seats), 0, 9000);
    expect(v.settled).toBe(true);
    expect(v.members[2].away).toBe(true);
  });

  it('shows a guest who decides, with the guest in front', () => {
    const v = new Party(rng(1), 0).view(me, room([seat(0, 'Tâm'), seat(1, 'Hào', { ready: true })]), 1, 9000);
    expect(v.host).toBe(false);
    expect(v.hostName).toBe('Tâm');
    expect(v.members[0]).toMatchObject({ name: 'Hào', kind: 'own', ready: true });
    expect(v.members[1]).toMatchObject({ name: 'Tâm', ready: true });
    expect(v.map).toBe(RANDOM);
  });

  it('marks the one who decides, also among people of the same name', () => {
    const v = new Party(rng(1), 0).view(me, room([seat(0, 'An'), seat(1, 'Hào'), seat(2, 'An')]), 1, 9000);
    expect(v.members.map((m) => m.host)).toEqual([false, true, false]);
    expect(new Party(rng(1), 0).view(me, null, null, 0).members.map((m) => m.host)).toEqual([true, ...Array(7).fill(false)]);
  });

  it('knows when the others are out on the road', () => {
    const v = new Party(rng(1), 0).view(me, room([seat(0, 'Tâm', { racing: true }), seat(1, 'Hào')], { phase: 'RACING' }), 1, 9000);
    expect(v.busy).toBe(true);
    expect(v.settled).toBe(false);
  });
});

describe('a random street', () => {
  it('is any of the ten but never the one before', () => {
    const random = rng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const map = drawMap(random, 4);
      expect(map).not.toBe(4);
      seen.add(map);
    }
    expect(seen.size).toBe(MAPS.length - 1);
    expect(drawMap(() => 0.9999, null)).toBe(MAPS.length - 1);
  });
});

describe('the street of a race that starts at once', () => {
  it('is never one of the long roads, nor the one before', () => {
    const random = rng(9);
    const seen = new Set<number>();
    for (let i = 0, before = -5; i < 400; i++) seen.add((before = ((next) => (expect(next).not.toBe(before), next))(drawShort(random, before))));
    expect([...seen].some((m) => MAPS[m].city === 'long')).toBe(false);
    expect(seen.size).toBe(MAPS.filter((m) => m.city !== 'long').length);
  });
});
