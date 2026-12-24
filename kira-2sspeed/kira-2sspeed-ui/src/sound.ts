import type { Pose } from './sim/car';
import { clamp, wrapAngle } from './sim/math';

/** [waveform, start Hz, end Hz, delay s, length s, loudness] */
type Tone = readonly [OscillatorType, number, number, number, number, number];
/** [filter start Hz, filter end Hz, delay s, length s, loudness] */
type Hiss = readonly [number, number, number, number, number];

const EFFECTS = {
  tick: { tones: [['square', 440, 440, 0, 0.13, 0.16]] },
  go: { tones: [['square', 880, 880, 0, 0.5, 0.18], ['square', 1320, 1320, 0, 0.5, 0.07]] },
  click: { tones: [['triangle', 620, 420, 0, 0.06, 0.2]] },
  coin: { tones: [['square', 988, 988, 0, 0.07, 0.1], ['square', 1319, 1319, 0.07, 0.24, 0.1]] },
  bottle: { tones: [['triangle', 523, 523, 0, 0.09, 0.22], ['triangle', 784, 784, 0.08, 0.09, 0.22], ['triangle', 1047, 1047, 0.16, 0.2, 0.22]] },
  mini: { hiss: [[900, 3800, 0, 0.32, 0.35]], tones: [['sawtooth', 220, 640, 0, 0.24, 0.12]] },
  pad: { hiss: [[700, 5200, 0, 0.5, 0.4]], tones: [['sawtooth', 180, 900, 0, 0.36, 0.13]] },
  nitro: { hiss: [[500, 6500, 0, 0.7, 0.5]], tones: [['sawtooth', 90, 420, 0, 0.5, 0.18]] },
  wall: { hiss: [[1600, 180, 0, 0.2, 0.7]], tones: [['sine', 130, 45, 0, 0.18, 0.6]] },
  land: { hiss: [[700, 140, 0, 0.16, 0.5]], tones: [['sine', 95, 40, 0, 0.16, 0.6]] },
  lap: { tones: [['triangle', 659, 659, 0, 0.1, 0.24], ['triangle', 880, 880, 0.1, 0.22, 0.24]] },
  finish: {
    tones: [
      ['square', 523, 523, 0, 0.13, 0.12], ['square', 659, 659, 0.13, 0.13, 0.12], ['square', 784, 784, 0.26, 0.13, 0.12],
      ['square', 1047, 1047, 0.39, 0.5, 0.14], ['triangle', 523, 523, 0.39, 0.5, 0.2],
    ],
  },
} satisfies Record<string, { tones?: readonly Tone[]; hiss?: readonly Hiss[] }>;

export type Effect = keyof typeof EFFECTS;

interface Engine {
  low: OscillatorNode;
  high: OscillatorNode;
  tone: BiquadFilterNode;
  gain: GainNode;
  skid: GainNode;
  rush: GainNode;
}

/** All sounds are made on the spot by the browser's synthesizer. Nothing plays before the first key press or tap. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private engine: Engine | null = null;
  private level = 0.7;

  get volume(): number {
    return this.level;
  }

  set volume(v: number) {
    this.level = clamp(v, 0, 1);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.level * this.level, this.ctx.currentTime, 0.03);
  }

  /** Must be called from a key press or a tap: browsers keep sound locked until then. */
  unlock(): void {
    if (this.ctx) {
      // Suspended by the browser, or interrupted by a phone call.
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.level * this.level;
    // Eight cars and a wall at once should not crackle.
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Silence while the tab is hidden. */
  sleep(on: boolean): void {
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  play(name: Effect): void {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise || this.level === 0 || ctx.state !== 'running') return;
    const effect: { tones?: readonly Tone[]; hiss?: readonly Hiss[] } = EFFECTS[name];
    const envelope = (at: number, length: number, loud: number): GainNode => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(loud, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + length);
      g.connect(master);
      return g;
    };
    for (const [type, from, to, delay, length, loud] of effect.tones ?? []) {
      const at = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(from, at);
      o.frequency.exponentialRampToValueAtTime(to, at + length);
      o.connect(envelope(at, length, loud));
      o.start(at);
      o.stop(at + length);
    }
    for (const [from, to, delay, length, loud] of effect.hiss ?? []) {
      const at = ctx.currentTime + delay;
      const s = ctx.createBufferSource();
      s.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 0.8;
      f.frequency.setValueAtTime(from, at);
      f.frequency.exponentialRampToValueAtTime(to, at + length);
      s.connect(f).connect(envelope(at, length, loud));
      s.start(at, Math.random() * 0.5, length);
    }
  }

  private startEngine(): Engine | null {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise) return null;
    const osc = (type: OscillatorType): OscillatorNode => {
      const o = ctx.createOscillator();
      o.type = type;
      o.start();
      return o;
    };
    const quiet = (): GainNode => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(master);
      return g;
    };
    const hiss = (hz: number, q: number, out: GainNode): void => {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = hz;
      f.Q.value = q;
      s.connect(f).connect(out);
      s.start();
    };
    const [low, high, tone, gain, skid, rush] = [osc('sawtooth'), osc('square'), ctx.createBiquadFilter(), quiet(), quiet(), quiet()];
    tone.type = 'lowpass';
    low.connect(tone);
    high.connect(tone);
    tone.connect(gain);
    hiss(1500, 2.4, skid);
    hiss(700, 0.5, rush);
    return { low, high, tone, gain, skid, rush };
  }

  /** Engine, tyres and wind of the own car; null turns them off. Call it once per frame. */
  drive(car: Pose | null, gas: boolean): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (!car) {
      if (!this.engine) return;
      for (const g of [this.engine.gain, this.engine.skid, this.engine.rush]) g.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const e = (this.engine ??= this.startEngine());
    if (!e) return;
    const speed = Math.abs(car.speed);
    // Five gears that overlap: the pitch climbs, drops and climbs again.
    const gear = Math.min(4, Math.floor(speed / 10.5));
    const inGear = speed / 10.5 - gear;
    const rpm = speed < 1 ? (gas ? 0.75 : 0.12) : 0.32 + gear * 0.07 + Math.min(1.2, inGear) * 0.42 + (car.nitroT > 0 ? 0.18 : 0);
    const hz = 42 + rpm * 118;
    e.low.frequency.setTargetAtTime(hz, now, 0.045);
    e.high.frequency.setTargetAtTime(hz * 0.503, now, 0.045);
    e.tone.frequency.setTargetAtTime(260 + rpm * 1500 * (gas ? 1 : 0.55), now, 0.05);
    e.gain.gain.setTargetAtTime(gas ? 0.13 : 0.07, now, 0.06);
    const slip = Math.abs(Math.sin(wrapAngle(car.yaw - car.dir)));
    e.skid.gain.setTargetAtTime(car.airborne || speed < 9 ? 0 : clamp((slip - 0.12) * 0.5, 0, 0.26), now, 0.04);
    e.rush.gain.setTargetAtTime(car.nitroT > 0 ? 0.4 : clamp((speed - 25) / 200, 0, 0.12), now, 0.08);
  }
}
