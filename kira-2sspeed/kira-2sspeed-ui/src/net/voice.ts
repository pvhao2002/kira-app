/** What a server tells about finding other browsers; `RTCIceServer` as it is. */
export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface Call {
  from: number;
  kind: 'offer' | 'answer';
  sdp: string;
}

/** The way to the others until their browsers have found each other. */
export interface VoiceLine {
  voice(on: boolean): void;
  signal(to: number, kind: Call['kind'], sdp: string): void;
}

/** What the browser has for this; something else in tests. */
export interface VoiceTools {
  mic(): Promise<MediaStream>;
  connect(config: RTCConfiguration): RTCPeerConnection;
  /** Lets it be heard; the result ends that. */
  play(stream: MediaStream): () => void;
  /** How loud it is right now, 0–1, until the end. */
  meter(stream: MediaStream): { level(): number; end(): void };
  later(fn: () => void, ms: number): void;
}

/** `denied`: not allowed to listen; `none`: no microphone; `gone`: it was taken away in the middle. */
export type Problem = 'denied' | 'none' | 'gone';

/** From here on it is speech and not a room. */
const LOUD = 0.03;
/** The browser may look for ways to itself this long before it is asked what it has found. */
const GATHER_MS = 2000;
const AGAIN_MS = 1000;
const TRIES = 2;

interface Peer {
  pc: RTCPeerConnection;
  silence: (() => void) | null;
  tries: number;
  failed: boolean;
}

/**
 * Voices of those in the room who want to talk, straight from browser to browser. Of two, the one with the lower seat calls.
 * The service only says who talks and passes on the calls.
 */
export class Voice {
  state: 'off' | 'asking' | 'on' | 'muted' = 'off';
  onProblem: (why: Problem) => void = () => {};
  /** `state` has changed. */
  onChange: () => void = () => {};
  private stream: MediaStream | null = null;
  private ear: ReturnType<VoiceTools['meter']> | null = null;
  private servers: IceServer[] = [];
  private me = -1;
  private readonly peers = new Map<number, Peer>();

  constructor(private readonly line: VoiceLine, private readonly tools: VoiceTools = browser) {}

  /** In this browser, on this page. */
  static get possible(): boolean {
    return typeof RTCPeerConnection !== 'undefined' && !!globalThis.navigator?.mediaDevices?.getUserMedia;
  }

  private turn(state: Voice['state']): void {
    this.state = state;
    this.onChange();
  }

  /** Joins in; after that, silent or not. From a tap, or the browser may refuse. */
  async toggle(): Promise<void> {
    const { state, stream } = this;
    if (state === 'asking') return;
    if (stream) {
      for (const t of stream.getAudioTracks()) t.enabled = state === 'muted';
      return this.turn(state === 'muted' ? 'on' : 'muted');
    }
    this.turn('asking');
    let got: MediaStream;
    try {
      got = await this.tools.mic();
    } catch (e) {
      if (this.now() === 'off') return;
      this.turn('off');
      return this.onProblem((e as Error)?.name === 'NotAllowedError' ? 'denied' : 'none');
    }
    // Left meanwhile.
    if (this.now() !== 'asking') return got.getTracks().forEach((t) => t.stop());
    this.stream = got;
    this.ear = this.tools.meter(got);
    for (const t of got.getAudioTracks()) {
      t.onended = () => {
        this.off();
        this.onProblem('gone');
      };
    }
    this.turn('on');
    this.line.voice(true);
  }

  /** What it is now, after something has been waited for. */
  private now(): Voice['state'] {
    return this.state;
  }

  /** Neither talks nor listens any more. */
  off(): void {
    if (this.state === 'off') return;
    this.lost();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ear?.end();
    this.ear = null;
    const told = this.stream !== null;
    this.stream = null;
    this.turn('off');
    if (told) this.line.voice(false);
  }

  /** The line to the service is down: it has forgotten who talks. */
  lost(): void {
    for (const slot of [...this.peers.keys()]) this.drop(slot);
  }

  /** In the room again. */
  back(): void {
    if (this.stream) this.line.voice(true);
  }

  ice(servers: IceServer[]): void {
    this.servers = servers;
  }

  /** Who talks in the room, as the service sees it. */
  room(me: number, talking: readonly number[]): void {
    this.me = me;
    const on = this.stream !== null && talking.includes(me);
    for (const slot of [...this.peers.keys()]) if (!on || !talking.includes(slot)) this.drop(slot);
    if (!on) return;
    for (const slot of talking) {
      if (slot === me || this.peers.has(slot)) continue;
      const peer = this.open(slot, 0);
      if (me < slot) void this.call(slot, peer);
    }
  }

  private drop(slot: number): void {
    const peer = this.peers.get(slot);
    if (!peer) return;
    this.peers.delete(slot);
    peer.pc.onconnectionstatechange = peer.pc.ontrack = null;
    peer.pc.close();
    peer.silence?.();
  }

  private open(slot: number, tries: number): Peer {
    this.drop(slot);
    const pc = this.tools.connect({ iceServers: this.servers });
    const peer: Peer = { pc, silence: null, tries, failed: false };
    this.peers.set(slot, peer);
    for (const t of this.stream!.getAudioTracks()) pc.addTrack(t, this.stream!);
    pc.ontrack = ({ streams: [theirs] }) => {
      peer.silence?.();
      peer.silence = this.tools.play(theirs);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') peer.tries = 0;
      if (pc.connectionState !== 'failed') return;
      // The other one waits for the next call.
      if (this.me > slot || peer.tries >= TRIES) return void (peer.failed = true);
      this.tools.later(() => {
        if (this.peers.get(slot) === peer) void this.call(slot, this.open(slot, peer.tries + 1));
      }, AGAIN_MS);
    };
    return peer;
  }

  private async call(slot: number, peer: Peer): Promise<void> {
    try {
      await peer.pc.setLocalDescription(await peer.pc.createOffer());
      await this.tell(slot, peer, 'offer');
    } catch {
      if (this.peers.get(slot) === peer) peer.failed = true;
    }
  }

  /** In one piece, with every way that was found, so nothing can come too early or in the wrong order. */
  private async tell(slot: number, peer: Peer, kind: Call['kind']): Promise<void> {
    const { pc } = peer;
    if (pc.iceGatheringState !== 'complete') {
      await new Promise<void>((done) => {
        pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && done());
        this.tools.later(done, GATHER_MS);
      });
    }
    if (this.peers.get(slot) === peer) this.line.signal(slot, kind, pc.localDescription!.sdp);
  }

  async signal({ from, kind, sdp }: Call): Promise<void> {
    if (!this.stream) return;
    let peer = this.peers.get(from);
    try {
      if (kind === 'answer') {
        await peer?.pc.setRemoteDescription({ type: kind, sdp });
        return;
      }
      if (!peer || peer.pc.remoteDescription || peer.failed) peer = this.open(from, 0);
      await peer.pc.setRemoteDescription({ type: kind, sdp });
      await peer.pc.setLocalDescription(await peer.pc.createAnswer());
      await this.tell(from, peer, 'answer');
    } catch {
      if (peer && this.peers.get(from) === peer) peer.failed = true;
    }
  }

  /** The seats of all who are heard right now. */
  speaking(): number[] {
    const loud = [...this.peers].filter(([, { pc }]) => pc.connectionState === 'connected'
      && pc.getReceivers().some((r) => (r.getSynchronizationSources?.()[0]?.audioLevel ?? 0) > LOUD)).map(([slot]) => slot);
    if (this.state === 'on' && this.ear!.level() > LOUD) loud.push(this.me);
    return loud.sort((a, b) => a - b);
  }

  /** The seats of those to whom no way leads. */
  unreachable(): number[] {
    return [...this.peers].filter(([, p]) => p.failed).map(([slot]) => slot);
  }
}

const browser: VoiceTools = {
  mic: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }),
  connect: (config) => new RTCPeerConnection(config),
  play(stream) {
    const audio = new Audio();
    audio.autoplay = true;
    audio.srcObject = stream;
    void audio.play().catch(() => {});
    return () => {
      audio.pause();
      audio.srcObject = null;
    };
  },
  meter(stream) {
    const ctx = new AudioContext();
    const ear = ctx.createAnalyser();
    ear.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(ear);
    const data = new Float32Array(ear.fftSize);
    return {
      level() {
        ear.getFloatTimeDomainData(data);
        return Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
      },
      end: () => void ctx.close(),
    };
  },
  later: (fn, ms) => void setTimeout(fn, ms),
};
