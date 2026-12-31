import { MAPS } from './maps';

/** From the easiest to the hardest; 1 is the first one. 0 is no medal. */
export const MEDALS = ['Đồng', 'Bạc', 'Vàng', 'Kim cương'] as const;
/** Coins for each, paid once. */
const PAYS = [100, 200, 400, 800];
/** How much longer than for a diamond one may take. */
const EASE = [1.25, 1.12, 1.05, 1];

/**
 * Seconds for a diamond over the usual distance: a little more than the test driver needs in the first vehicle, whoever sits in it
 * (`medals.test.ts`). Measure again when the handling or a street changes.
 */
const DIAMOND: Record<string, number> = {
  'nguyen-hue': 57.5, 'dong-khoi': 73.5, 'ben-thanh': 59, 'bui-vien': 57.5, 'bach-dang': 80.5, 'ho-guom': 73.5, 'pho-co': 67, 'trang-tien': 67.5,
  'thanh-nien': 101.5, 'phan-dinh-phung': 63.5, ute: 118, 'thu-duc': 105.5, 'tan-son-nhat': 113, 'thai-van-lung': 61.5, 'tran-duy-hung': 106,
  'ho-tay': 105.5, 'ha-giang': 119.5, 'chua-chan': 102.5, uit: 104, prenn: 111, 'lang-dai-hoc': 112, 'ben-thanh-ba-son': 65.5,
};

/** Times in ms, one per medal, to the half second. Empty for a street that is none. */
export const goalsOf = (id: string): number[] => (DIAMOND[id] ? EASE.map((k) => Math.round(DIAMOND[id] * k * 2) * 500) : []);

/** The best medal this time is good for. */
export const medalOf = (id: string, ms: number | undefined): number => goalsOf(id).filter((goal) => ms !== undefined && ms <= goal).length;

/** Coins for the medals between the best time so far and a new one. */
export function bonusFor(id: string, before: number | undefined, ms: number): number {
  let sum = 0;
  for (let m = medalOf(id, before); m < medalOf(id, ms); m++) sum += PAYS[m];
  return sum;
}

/** All medals of a player; one of gold counts for the two before it too. */
export const medalsIn = (best: Record<string, number>): number => MAPS.reduce((n, { id }) => n + medalOf(id, best[id]), 0);
export const ALL_MEDALS = MAPS.length * MEDALS.length;
