import type { Pose } from './sim/car';
import type { ModelId } from './shop/catalog';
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
  step: { hiss: [[520, 170, 0, 0.07, 0.13]], tones: [['sine', 92, 58, 0, 0.06, 0.09]] },
  jog: { hiss: [[760, 200, 0, 0.08, 0.24]], tones: [['sine', 112, 60, 0, 0.07, 0.16]] },
  hop: { hiss: [[500, 1100, 0, 0.12, 0.12]] },
  bird: { tones: [['sine', 3100, 4200, 0, 0.07, 0.035], ['sine', 4300, 3300, 0.1, 0.09, 0.035], ['sine', 3500, 4500, 0.26, 0.07, 0.03]] },
  beep: { tones: [['square', 415, 415, 0, 0.09, 0.025], ['square', 415, 415, 0.16, 0.14, 0.025]] },
  shutter: { hiss: [[3600, 2400, 0, 0.035, 0.5], [2600, 1500, 0.09, 0.05, 0.45]] },
  throw: { hiss: [[900, 2600, 0, 0.16, 0.4]] },
  bonk: { hiss: [[2200, 300, 0, 0.12, 0.6]], tones: [['triangle', 520, 120, 0, 0.22, 0.5], ['sine', 900, 1500, 0.1, 0.3, 0.12]] },
  horn: { tones: [['sawtooth', 311, 311, 0, 0.55, 0.2], ['sawtooth', 392, 392, 0, 0.55, 0.16], ['square', 156, 156, 0, 0.55, 0.12]] },
  pop: { tones: [['sine', 320, 760, 0, 0.09, 0.3]] },
  lap: { tones: [['triangle', 659, 659, 0, 0.1, 0.24], ['triangle', 880, 880, 0.1, 0.22, 0.24]] },
  finish: {
    tones: [
      ['square', 523, 523, 0, 0.13, 0.12], ['square', 659, 659, 0.13, 0.13, 0.12], ['square', 784, 784, 0.26, 0.13, 0.12],
      ['square', 1047, 1047, 0.39, 0.5, 0.14], ['triangle', 523, 523, 0.39, 0.5, 0.2],
    ],
  },
} satisfies Record<string, { tones?: readonly Tone[]; hiss?: readonly Hiss[] }>;

/** Everybody knows by its horn what comes from behind. */
const HORNS: Record<ModelId, readonly Tone[]> = {
  sen: [['square', 440, 432, 0, 0.26, 0.1]],
  loc: [['square', 587, 580, 0, 0.12, 0.1], ['square', 587, 580, 0.15, 0.13, 0.1]],
  'ha-long': [['square', 494, 490, 0, 0.3, 0.08], ['square', 622, 617, 0, 0.3, 0.07]],
  'thang-long': [['sawtooth', 349, 349, 0, 0.33, 0.13], ['sawtooth', 440, 440, 0, 0.33, 0.11]],
  'cuu-long': [['sawtooth', 196, 196, 0, 0.35, 0.15], ['sawtooth', 247, 247, 0, 0.35, 0.13], ['sawtooth', 294, 294, 0, 0.35, 0.1]],
  bao: [['sawtooth', 466, 466, 0, 0.15, 0.13], ['sawtooth', 622, 622, 0.16, 0.18, 0.13]],
};

export type Effect = keyof typeof EFFECTS;

/** The tune of the loading screen, made up for this game. Four chords, one bar each; bass and melody in half beats. */
export const HALF_BEAT = 0.25;
const CHORDS = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]] as const;
const BASS = [1, 0, 1, 1, 0, 1, 1, 0];
/** Semitones above A4. */
const TUNE = [12, null, 10, null, 7, null, 10, 12, null, 7, null, 5, 7, null, 3, null];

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
  private stage: GainNode | null = null;
  private band = 0;
  private shower: GainNode | null = null;
  private town: { hum: GainNode; talk: GainNode } | null = null;
  private film: MediaStreamAudioDestinationNode | null = null;
  private level = 0.7;
  private under = false;

  get volume(): number {
    return this.level;
  }

  set volume(v: number) {
    this.level = clamp(v, 0, 1);
    this.fade(0.03);
  }

  /** Lower, as long as somebody speaks. */
  set quiet(on: boolean) {
    if (on === this.under) return;
    this.under = on;
    this.fade(on ? 0.06 : 0.4);
  }

  private get gain(): number {
    return this.level * this.level * (this.under ? 0.3 : 1);
  }

  private fade(seconds: number): void {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.gain, this.ctx.currentTime, seconds);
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
    this.master.gain.value = this.gain;
    // Eight cars and a wall at once should not crackle.
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Everything that is heard, for a film; null while there is no sound yet. */
  tap(): MediaStream | null {
    const { ctx, master } = this;
    if (!ctx || !master) return null;
    if (!this.film) {
      this.film = ctx.createMediaStreamDestination();
      master.connect(this.film);
    }
    return this.film.stream;
  }

  /** Silence while the tab is hidden. */
  sleep(on: boolean): void {
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  play(name: Effect): void {
    const { ctx, master } = this;
    if (!ctx || !master || this.level === 0 || ctx.state !== 'running') return;
    const effect: { tones?: readonly Tone[]; hiss?: readonly Hiss[] } = EFFECTS[name];
    for (const t of effect.tones ?? []) this.tone(ctx, master, ctx.currentTime, t);
    for (const t of effect.hiss ?? []) this.hiss(ctx, master, ctx.currentTime, t);
  }

  /** A horn, as loud as it is near: 0 to 1. */
  honk(model: ModelId, near: number): void {
    const { ctx, master } = this;
    if (!ctx || !master || this.level === 0 || near < 0.02 || ctx.state !== 'running') return;
    for (const [type, from, to, delay, length, loud] of HORNS[model]) this.tone(ctx, master, ctx.currentTime, [type, from, to, delay, length, loud * near]);
  }

  private envelope(ctx: AudioContext, out: AudioNode, at: number, length: number, loud: number): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(loud, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    g.connect(out);
    return g;
  }

  private tone(ctx: AudioContext, out: AudioNode, now: number, [type, from, to, delay, length, loud]: Tone): void {
    const at = now + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + length);
    o.connect(this.envelope(ctx, out, at, length, loud));
    o.start(at);
    o.stop(at + length);
  }

  private hiss(ctx: AudioContext, out: AudioNode, now: number, [from, to, delay, length, loud]: Hiss): void {
    const at = now + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + length);
    s.connect(f).connect(this.envelope(ctx, out, at, length, loud));
    s.start(at, Math.random() * 0.5, length);
  }

  /** The music while everyone dances, 120 beats a minute like the steps. Off fades it out. */
  dance(on: boolean): void {
    clearInterval(this.band);
    const { ctx, master } = this;
    if (!ctx || !master) return;
    if (this.stage) {
      const old = this.stage;
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      setTimeout(() => old.disconnect(), 600);
      this.stage = null;
    }
    if (!on) return;
    const out = ctx.createGain();
    out.connect(master);
    this.stage = out;
    const start = ctx.currentTime + 0.05;
    let n = 0;
    // Half beats are written a little ahead, so a busy page does not break the rhythm.
    const write = (): void => {
      for (; start + n * HALF_BEAT < ctx.currentTime + 1.5; n++) this.halfBeat(ctx, out, start + n * HALF_BEAT, n);
    };
    write();
    this.band = window.setInterval(write, 300);
  }

  private halfBeat(ctx: AudioContext, out: AudioNode, at: number, n: number): void {
    const [root, third, fifth] = CHORDS[(n >> 3) % CHORDS.length];
    const k = n % 8;
    if (n % 2 === 0) this.tone(ctx, out, at, ['sine', 150, 42, 0, 0.2, 0.75]);
    else this.hiss(ctx, out, at, [9000, 7000, 0, 0.05, 0.22]);
    if (k === 2 || k === 6) this.hiss(ctx, out, at, [1900, 1300, 0, 0.14, 0.5]);
    if (BASS[k]) this.tone(ctx, out, at, ['triangle', root / 4, root / 4, 0, 0.21, 0.42]);
    if (k === 3 || k === 6) for (const hz of [root, third, fifth]) this.tone(ctx, out, at, ['sawtooth', hz, hz, 0, 0.16, 0.045]);
    const note = TUNE[n % TUNE.length];
    if (note !== null) this.tone(ctx, out, at, ['square', 440 * 2 ** (note / 12), 440 * 2 ** (note / 12), 0, 0.17, 0.07]);
  }

  /** Rain on roofs and road for as long as it is on. */
  rain(on: boolean): void {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise || ctx.state !== 'running') return;
    if (!this.shower) {
      if (!on) return;
      const out = (this.shower = ctx.createGain());
      out.gain.value = 0;
      out.connect(master);
      // A roar far away and the drops close by.
      for (const [type, hz, rate] of [['lowpass', 900, 0.7], ['highpass', 5200, 1]] as const) {
        const s = ctx.createBufferSource();
        s.buffer = noise;
        s.loop = true;
        s.playbackRate.value = rate;
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = hz;
        s.connect(f).connect(out);
        s.start();
      }
    }
    this.shower.gain.setTargetAtTime(on ? 0.085 : 0, ctx.currentTime, 0.25);
  }

  /** What one hears on the pavement: engines, near or far, and people talking, each 0 to 1. Both 0 is silence. */
  street(cars: number, people: number): void {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise || ctx.state !== 'running') return;
    if (!this.town) {
      if (!cars && !people) return;
      const layer = (type: BiquadFilterType, hz: number, q: number, rate: number, sway: number): GainNode => {
        const out = ctx.createGain();
        out.gain.value = 0;
        out.connect(master);
        const s = ctx.createBufferSource();
        s.buffer = noise;
        s.loop = true;
        s.playbackRate.value = rate;
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = hz;
        f.Q.value = q;
        // Swells, as voices and engines do.
        const swell = ctx.createGain();
        swell.gain.value = 0.7;
        const slow = ctx.createOscillator();
        slow.frequency.value = sway;
        const much = ctx.createGain();
        much.gain.value = 0.3;
        slow.connect(much).connect(swell.gain);
        slow.start();
        s.connect(f).connect(swell).connect(out);
        s.start();
        return out;
      };
      this.town = { hum: layer('lowpass', 190, 0.8, 0.45, 0.31), talk: layer('bandpass', 620, 1.6, 0.8, 3.7) };
    }
    this.town.hum.gain.setTargetAtTime(cars * 0.4, ctx.currentTime, 0.2);
    this.town.talk.gain.setTargetAtTime(people * 0.05, ctx.currentTime, 0.4);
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
