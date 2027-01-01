import { MAPS } from '../sim/maps';
import { ALL_MEDALS, medalOf, medalsIn } from '../sim/medals';
import { PLACES } from '../sim/places';
import { ALL_STARS } from '../sim/trials';
import { CARS } from './catalog';
import type { Profile } from './profile';
import { starsIn } from './stars';

/** What a player has done so far, apart from what the profile knows already. */
export interface Stats {
  wins: number;
  /** Races won in a room with other people. */
  rooms: number;
  /** Times somebody else's run was beaten. */
  duels: number;
  /** Metres raced. */
  metres: number;
  /** Seconds. */
  drift: number;
  nitros: number;
  /** Passengers taken and meals brought, and the coins for them. */
  rides: number;
  meals: number;
  fares: number;
}

export const noStats = (): Stats => ({ wins: 0, rooms: 0, duels: 0, metres: 0, drift: 0, nitros: 0, rides: 0, meals: 0, fares: 0 });

export interface Title {
  id: string;
  name: string;
  text: string;
  goal: number;
  /** Once. */
  coins: number;
  have(p: Profile): number;
}

/** Coins for a place seen for the first time, and for the last one of a street on top. */
export const STAMP_COINS = 20;
export const FULL_COINS = 150;
export const ALL_STAMPS = PLACES.reduce((n, all) => n + all.length, 0);

const stampsOn = (p: Profile, map: number): number => p.stamps[MAPS[map].id]?.length ?? 0;
export const stampsIn = (p: Profile): number => MAPS.reduce((n, _, map) => n + stampsOn(p, map), 0);
export const fullStreets = (p: Profile): number => MAPS.filter((_, map) => stampsOn(p, map) === PLACES[map].length).length;
const medalled = (p: Profile): number => MAPS.filter(({ id }) => medalOf(id, p.best[id]) > 0).length;

/** The ids are kept in saves. In the order of the page; whoever has several is called by the last one. */
export const TITLES: readonly Title[] = [
  { id: 'dua-1', name: 'Tay lái mới', text: 'Chạy xong trận đầu tiên', goal: 1, coins: 50, have: (p) => p.races },
  { id: 'dua-25', name: 'Quen đường', text: 'Chạy 25 trận', goal: 25, coins: 200, have: (p) => p.races },
  { id: 'pho-1', name: 'Khách bộ hành', text: 'Đủ dấu một con đường', goal: 1, coins: 100, have: fullStreets },
  { id: 'cuoc-10', name: 'Xế quen', text: 'Chở 10 khách', goal: 10, coins: 200, have: (p) => p.stats.rides },
  { id: 'mon-10', name: 'Shipper ruột', text: 'Giao 10 món', goal: 10, coins: 200, have: (p) => p.stats.meals },
  { id: 'n2o-100', name: 'Nghiện N2O', text: 'Xả N2O 100 lần', goal: 100, coins: 200, have: (p) => p.stats.nitros },
  { id: 'drift-300', name: 'Trượt vỏ chuối', text: 'Drift tổng cộng 300 giây', goal: 300, coins: 300, have: (p) => p.stats.drift },
  { id: 'chuoi-7', name: 'Khách quen', text: 'Nối chuỗi 7 ngày', goal: 7, coins: 300, have: (p) => p.daily.streak },
  { id: 'phong-5', name: 'Vua phòng', text: 'Thắng 5 trận trong phòng có bạn bè', goal: 5, coins: 400, have: (p) => p.stats.rooms },
  { id: 'duoi-5', name: 'Thợ săn xe mờ', text: 'Thắng 5 lời thách đấu', goal: 5, coins: 400, have: (p) => p.stats.duels },
  { id: 'nhat-10', name: 'Quen mặt ở bục', text: 'Về nhất 10 trận', goal: 10, coins: 300, have: (p) => p.stats.wins },
  { id: 'km-200', name: 'Mòn lốp', text: 'Đua 200 km', goal: 200, coins: 400, have: (p) => p.stats.metres / 1000 },
  { id: 'xe-6', name: 'Chủ bãi xe', text: `Có đủ ${CARS.length} chiếc xe`, goal: CARS.length, coins: 500, have: (p) => p.owned.car.length },
  { id: 'sao-20', name: 'Nhặt sao', text: 'Được 20 sao ở Thử thách', goal: 20, coins: 300, have: starsIn },
  { id: 'dua-100', name: 'Dân đua', text: 'Chạy 100 trận', goal: 100, coins: 500, have: (p) => p.races },
  { id: 'nhat-50', name: 'Khó chịu nhất phố', text: 'Về nhất 50 trận', goal: 50, coins: 800, have: (p) => p.stats.wins },
  { id: 'huy-chuong', name: 'Cổ đeo nặng trĩu', text: 'Có huy chương trên mọi con đường', goal: MAPS.length, coins: 800, have: medalled },
  { id: 'sao-het', name: 'Hái hết sao', text: 'Đủ ba sao mọi màn Thử thách', goal: ALL_STARS, coins: 1000, have: starsIn },
  { id: 'pho-het', name: 'Thổ địa', text: 'Đủ dấu mọi con đường', goal: MAPS.length, coins: 1000, have: fullStreets },
  { id: 'kim-cuong', name: 'Huyền thoại đường phố', text: 'Đủ bốn huy chương trên mọi con đường', goal: ALL_MEDALS, coins: 2000, have: (p) => medalsIn(p.best) },
];

/** What this player is called; nothing for somebody new. */
export const titleOf = (p: Profile): string | null => TITLES.filter(({ id }) => p.titles.includes(id)).at(-1)?.name ?? null;

/** Gives every title that has been earned, and pays for it. */
export function honour(p: Profile): { coins: number; names: string[] } {
  let coins = 0;
  const names: string[] = [];
  for (const t of TITLES) {
    if (p.titles.includes(t.id) || t.have(p) < t.goal) continue;
    p.titles.push(t.id);
    coins += t.coins;
    names.push(t.name);
  }
  p.coins += coins;
  return { coins, names };
}

/** A stamp in the notebook for having been at a place. Returns the coins for it, 0 when it is there already. */
export function stamp(p: Profile, map: number, place: number): number {
  const all = PLACES[map];
  const had = p.stamps[MAPS[map].id] ?? [];
  if (!all[place] || had.includes(place)) return 0;
  p.stamps[MAPS[map].id] = [...had, place];
  const coins = STAMP_COINS + (had.length + 1 === all.length ? FULL_COINS : 0);
  p.coins += coins;
  return coins;
}
