import { clamp } from './math';

/** What a ride costs before the wheels turn, xu. */
export const FLOOR = 20;
export const STARS = 5;
/** Metres per second a passenger thinks of as swift, and the time to pull in and out. */
const [PACE, STOPS] = [21, 6];

/** Fixed before the ride, in fives like money. */
export const price = (metres: number, wheels: 2 | 4): number => Math.round(((FLOOR + metres * 0.05) * (wheels === 4 ? 1.5 : 1)) / 5) * 5;

/** Seconds a good driver needs. */
export const expected = (metres: number): number => metres / PACE + STOPS;

export interface Drive {
  metres: number;
  /** From the pick-up to the end. */
  seconds: number;
  /** How often something was hit. */
  walls: number;
}

/** What a passenger gives, 1 to 5. */
export function starsFor({ metres, seconds, walls }: Drive): number {
  const late = seconds / expected(metres);
  return clamp(STARS - Math.floor(walls / 2) - (late > 2 ? 2 : late > 1.3 ? 1 : 0), 1, STARS);
}

/** Seconds until somebody is too hungry to be pleased. */
export const deadline = (metres: number): number => Math.round(expected(metres) * 1.4);

/** The same for a meal: in time, and with the soup still in the bowl. */
export function starsForMeal({ metres, seconds, spilt }: { metres: number; seconds: number; spilt: number }): number {
  const late = seconds / deadline(metres);
  return clamp(STARS - Math.floor(spilt * 3.3) - (late > 2 ? 2 : late > 1 ? 1 : 0), 1, STARS);
}

/** On top of the price, for the driver. */
export const tipFor = (fare: number, stars: number): number => Math.round(fare * (stars === 5 ? 0.5 : stars === 4 ? 0.2 : 0));
