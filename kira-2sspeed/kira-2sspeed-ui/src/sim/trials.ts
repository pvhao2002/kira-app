import { MAPS } from './maps';
import { clamp } from './math';
import { Score, type Slide } from './score';
import { sample, type Track } from './track';
import { SLOSH, SPLASH } from './trip';

/** What there is to do: through gates, drift points, get past others, carry a soup, be fast at the camera, squeeze past people, be quick. */
export type Task = 'gates' | 'drift' | 'pass' | 'pho' | 'camera' | 'rush' | 'sprint';

export interface Trial {
  /** Kept in saves. */
  id: string;
  name: string;
  map: number;
  task: Task;
  /** Metres after the start line at which it begins. */
  at: number;
  /** Metres to drive, 0 where only the time counts. */
  reach: number;
  /** It is over then, wherever one is. */
  seconds: number;
  /** What one, two and three stars ask for. */
  stars: readonly [number, number, number];
  /** How good those to be passed are, as in `SKILLS`, the nearest first. */
  rivals?: readonly number[];
}

const on = (id: string): number => MAPS.findIndex((m) => m.id === id);

/** Gates are this many metres apart. */
export const EVERY = 55;
/** Half of the way through one. */
export const HALF = 1.9;
/** Who is to be passed stands so many metres in front at the start. */
export const AHEAD = [14, 26, 38];

/** In the order of the page. */
export const TRIALS: readonly Trial[] = [
  { id: 'coc-1', name: 'Lách cổng đại lộ', map: on('tran-duy-hung'), task: 'gates', at: 30, reach: 605, seconds: 24, stars: [6, 8, 10] },
  { id: 'toc-1', name: 'Bắn tốc độ', map: on('tran-duy-hung'), task: 'camera', at: 25, reach: 700, seconds: 45, stars: [160, 185, 208] },
  { id: 'vuot-1', name: 'Vượt mặt bên hồ', map: on('ho-guom'), task: 'pass', at: 0, reach: 700, seconds: 60, stars: [1, 2, 3], rivals: [0.1, 0.5, 0.9] },
  { id: 'pho-1', name: 'Bưng phở phố cổ', map: on('pho-co'), task: 'pho', at: 150, reach: 750, seconds: 25, stars: [50, 80, 95] },
  { id: 'tan-1', name: 'Lách giờ tan tầm', map: on('thu-duc'), task: 'rush', at: 0, reach: 0, seconds: 35, stars: [300, 1000, 2200] },
  { id: 'drift-1', name: 'Trượt Tràng Tiền', map: on('trang-tien'), task: 'drift', at: 225, reach: 0, seconds: 40, stars: [500, 1400, 3000] },
  { id: 'nhanh-1', name: 'Đổ đèo Prenn', map: on('prenn'), task: 'sprint', at: 2800, reach: 1100, seconds: 34, stars: [34, 27, 24] },
  { id: 'coc-2', name: 'Lách cổng Thái Văn Lung', map: on('thai-van-lung'), task: 'gates', at: 20, reach: 715, seconds: 27, stars: [7, 10, 12] },
  { id: 'toc-2', name: 'Máy đo sân bay', map: on('tan-son-nhat'), task: 'camera', at: 1050, reach: 900, seconds: 45, stars: [160, 190, 212] },
  { id: 'vuot-2', name: 'Vượt mặt làng đại học', map: on('lang-dai-hoc'), task: 'pass', at: 1500, reach: 900, seconds: 60, stars: [1, 2, 3], rivals: [0.4, 0.8, 1.1] },
  { id: 'pho-2', name: 'Bưng phở lên đèo', map: on('prenn'), task: 'pho', at: 1500, reach: 950, seconds: 27, stars: [50, 80, 95] },
  { id: 'tan-2', name: 'Kẹt xe Tràng Tiền', map: on('trang-tien'), task: 'rush', at: 0, reach: 0, seconds: 45, stars: [500, 1800, 4000] },
  { id: 'drift-2', name: 'Cua tay áo Hà Giang', map: on('ha-giang'), task: 'drift', at: 1600, reach: 0, seconds: 45, stars: [3000, 8000, 14000] },
  { id: 'nhanh-2', name: 'Chạy đèo Hà Giang', map: on('ha-giang'), task: 'sprint', at: 1600, reach: 1000, seconds: 36, stars: [36, 28, 25] },
  { id: 'coc-3', name: 'Lách cổng xuống núi', map: on('chua-chan'), task: 'gates', at: 3000, reach: 880, seconds: 32, stars: [9, 13, 15] },
];

export const ALL_STARS = TRIALS.length * 3;

/** 0 to 3. Only in a sprint less is better, and nothing at all is never enough. */
export const starsOf = ({ task, stars }: Trial, value: number): number =>
  value > 0 ? stars.filter((goal) => (task === 'sprint' ? value <= goal : value >= goal)).length : 0;

export const better = ({ task }: Trial, value: number, than: number): boolean => value > 0 && (than <= 0 || (task === 'sprint' ? value < than : value > than));

export interface Gate {
  /** Metres along the lap and to the right of the middle of the road. */
  s: number;
  d: number;
  state: 'ahead' | 'through' | 'missed';
}

/** Left and right in turn, further out where the road is wide. */
export function gatesOf(trial: Trial, track: Track): Gate[] {
  if (trial.task !== 'gates') return [];
  return Array.from({ length: Math.floor(trial.reach / EVERY) - 1 }, (_, n): Gate => {
    const s = track.start + trial.at + (n + 1.5) * EVERY;
    const wide = clamp(track.hw[sample(track, Math.round(s / track.ds))] - HALF - 2.4, 1, 4);
    // Every third one asks for less: no rhythm to fall into.
    return { s, d: (n % 2 ? -1 : 1) * wide * (n % 3 === 2 ? 0.35 : 0.9), state: 'ahead' };
  });
}

interface Car extends Slide {
  progress: number;
  d: number;
}

/** One go at a trial. */
export class Tryout {
  /** What counts for the stars, so far. */
  value = 0;
  over = false;
  /** Metres since the start. */
  metres = 0;
  seconds = 0;
  readonly gates: Gate[];
  readonly score = new Score();
  /** What is left of the soup. */
  private soup = 1;
  private bumped = -1;
  private next = 0;
  private from: number | null = null;

  constructor(readonly trial: Trial, private readonly track: Track) {
    this.gates = gatesOf(trial, track);
  }

  get left(): number {
    return Math.max(0, this.trial.seconds - this.seconds);
  }

  /** 0 to 1. */
  get broth(): number {
    return this.soup;
  }

  /** `wall`: something was hit just now. `passed`: how many of the others are behind, or what squeezing past was worth. */
  step(dt: number, car: Car, wall: boolean, passed = 0): void {
    if (this.over) return;
    const { trial: { task, reach }, track, gates } = this;
    this.from ??= car.progress;
    this.seconds += dt;
    this.metres = (car.progress - this.from) * track.span;
    if (task === 'drift') {
      if (wall) this.score.hit();
      this.score.step(dt, car);
      this.value = this.score.total;
    } else if (task === 'pho') {
      if (wall && this.seconds > this.bumped + 0.5) {
        this.bumped = this.seconds;
        this.soup -= SPLASH;
      }
      if (car.drifting) this.soup -= dt * SLOSH * 2;
      this.soup = Math.max(0, this.soup);
    } else if (task === 'rush' || task === 'pass') this.value = passed;
    while (this.next < gates.length && this.metres + this.trial.at + track.start >= gates[this.next].s) {
      const gate = gates[this.next++];
      gate.state = Math.abs(car.d - gate.d) <= HALF ? 'through' : 'missed';
      if (gate.state === 'through') this.value++;
    }
    const there = reach > 0 && this.metres >= reach;
    if (!there && this.left > 0) return;
    this.over = true;
    if (task === 'drift') {
      this.score.finish();
      this.value = this.score.total;
    } else if (!there && (task === 'pho' || task === 'camera' || task === 'sprint' || task === 'pass')) this.value = 0;
    else if (task === 'pho') this.value = Math.round(this.soup * 100);
    else if (task === 'camera') this.value = Math.round(car.speed * 3.6);
    else if (task === 'sprint') this.value = Math.round(this.seconds * 10) / 10;
  }
}
