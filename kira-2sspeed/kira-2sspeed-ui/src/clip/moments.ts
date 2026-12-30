import type { Pose } from '../sim/car';

export interface Moment {
  /** Race time. */
  ms: number;
  /** What to call it. */
  words: string;
}

type Kind = 'none' | 'drift' | 'air' | 'pass' | 'told';

/** Seconds in which the excitement fades. */
const FADE = 1.5;
/** The crush at the start is no feat. */
const FROM_MS = 6000;
/** Metres: how far away somebody may be to be passed, and how much two may jump between two looks. */
const BESIDE = 6;
const JUMP = 4;
/** Metres over the road that look like something. */
const HIGH = 0.9;
/** Worth showing at all. */
const LEAST = 1;

/**
 * Finds the most exciting moment of a race: what a driver does adds to the excitement, which fades by itself. Where it was
 * highest is what a clip will be about.
 */
export class Moments {
  private heat = 0;
  private top = LEAST;
  private drift = 0;
  private extra = 0;
  /** What is happening, and what was when it was at its best. Words are made of it only when somebody asks. */
  private kind: Kind = 'none';
  private amount = 0;
  private told = '';
  private readonly peak = { ms: 0, kind: 'none' as Kind, amount: 0, told: '' };
  private readonly gaps: number[] = [];

  /** `name`: of the vehicle with this number. */
  constructor(private readonly name: (n: number) => string) {}

  /** Something the rules of this race know about, on its own worth `heat`; a second of drifting is worth 1. */
  hit(heat: number, words: string): void {
    this.extra += heat;
    this.kind = 'told';
    this.told = words;
  }

  get best(): Moment | null {
    const { ms, kind, amount, told } = this.peak;
    if (kind === 'none') return null;
    return { ms, words: kind === 'drift' ? `Drift ${amount.toFixed(1).replace('.', ',')} giây` : kind === 'air' ? 'Bay lên trời' : kind === 'pass' ? `Vượt ${this.name(amount)}` : told };
  }

  /**
   * `gaps`: how many metres the own vehicle is ahead of each other one, less than 0 when behind, NaN for those who are not there.
   * True when nothing before was as good.
   */
  note(ms: number, dt: number, own: Pose, gaps: readonly number[]): boolean {
    this.heat *= Math.exp(-dt / FADE);
    if (own.drifting) {
      this.drift += dt;
      this.heat += dt * (Math.abs(own.speed) / 30);
      if (this.drift > 0.8) [this.kind, this.amount] = ['drift', this.drift];
    } else this.drift = 0;
    if (own.airborne && own.y - own.road > HIGH) {
      this.heat += dt * 2.4;
      this.kind = 'air';
    }
    if (own.nitroT > 0) this.heat += dt * 0.35;
    for (let n = 0; n < gaps.length; n++) {
      const [was, is] = [this.gaps[n], gaps[n]];
      this.gaps[n] = is;
      if (!(was < 0 && is >= 0) || is - was > JUMP || is > BESIDE || ms < FROM_MS) continue;
      this.heat += 1.6;
      [this.kind, this.amount] = ['pass', n];
    }
    this.heat += this.extra;
    this.extra = 0;
    if (ms < FROM_MS || this.heat <= this.top || this.kind === 'none') return false;
    this.top = this.heat;
    const { peak } = this;
    peak.ms = ms;
    peak.kind = this.kind;
    peak.amount = this.amount;
    peak.told = this.told;
    return true;
  }
}
