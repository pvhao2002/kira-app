import { EV, type Car } from '../sim/car';

export type Steering = 'keys' | 'arrows' | 'wheel' | 'pad';

/** A hint that is not followed goes away. */
const PATIENCE = 12;

const WORDS: Record<Steering, { drive: string; drift: string; mini: string | null; nitro: string }> = {
  keys: {
    drive: 'Giữ ↑ để chạy, ← → để lái',
    drift: 'Vào cua: giữ Shift cùng ← hoặc → để drift',
    mini: 'Nhả Shift, thấy chữ Phun nhỏ thì nhấn W để vọt đi',
    nitro: 'Có bình N2O rồi, nhấn Ctrl để xả',
  },
  pad: {
    drive: 'Giữ RT để chạy, cần trái để lái',
    drift: 'Vào cua: vừa lái vừa giữ A để drift',
    mini: 'Nhả A, thấy chữ Phun nhỏ thì nhấn B để vọt đi',
    nitro: 'Có bình N2O rồi, nhấn X để xả',
  },
  arrows: {
    drive: 'Xe tự chạy. Bấm ← → để lái',
    drift: 'Vào cua: vừa lái vừa giữ nút Drift',
    mini: null, // comes by itself for thumbs
    nitro: 'Có bình N2O rồi, bấm nút hình cái bình để xả',
  },
  wheel: {
    drive: 'Xe tự chạy. Kéo vô lăng để lái',
    drift: 'Vào cua: vừa lái vừa giữ nút Drift',
    mini: null,
    nitro: 'Có bình N2O rồi, bấm nút hình cái bình để xả',
  },
};

/** Explains the game during the first race, one thing at a time, when it is of use. */
export class Coach {
  hint: string | null = null;
  private readonly words;
  private readonly over = { drive: false, drift: false, mini: false, nitro: false };
  /** Seconds each of them has been done, and shown. */
  private driven = 0;
  private drifted = 0;
  private readonly shown = { drive: 0, drift: 0, mini: 0, nitro: 0 };

  constructor(by: Steering) {
    this.words = WORDS[by];
    this.over.mini = this.words.mini === null;
  }

  /** Once per picture while the race is on; `events` are those of the car since the last time. */
  step(dt: number, car: Pick<Car, 'speed' | 'drifting' | 'bottles' | 'nitroT'>, events: number): void {
    const { over, shown } = this;
    if (car.speed > 10) this.driven += dt;
    if (car.drifting) this.drifted += dt;
    if (this.driven > 4) over.drive = true;
    if (this.drifted > 1.2) over.drift = true;
    if (events & EV.MINI) over.mini = true;
    if (car.nitroT > 0) over.nitro = true;
    const now = car.bottles > 0 && !over.nitro ? 'nitro' : !over.drive ? 'drive' : !over.drift ? 'drift' : !over.mini ? 'mini' : null;
    this.hint = now && this.words[now];
    if (now && (shown[now] += dt) > PATIENCE) over[now] = true;
  }
}
