import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Voice, type VoiceTools } from './voice';

class FakePeer {
  static all: FakePeer[] = [];
  connectionState = 'new';
  iceGatheringState = 'complete';
  localDescription: { type: string; sdp: string } | null = null;
  remote: { type: string; sdp: string } | null = null;
  tracks: unknown[] = [];
  closed = false;
  level = 0;
  onconnectionstatechange: (() => void) | null = null;
  ontrack: ((e: { streams: unknown[] }) => void) | null = null;
  constructor(readonly config: { iceServers: unknown[] }) {
    FakePeer.all.push(this);
  }
  addTrack(track: unknown): void { this.tracks.push(track); }
  createOffer = async () => ({ type: 'offer', sdp: `offer ${FakePeer.all.indexOf(this)}` });
  createAnswer = async () => ({ type: 'answer', sdp: `answer to ${this.remote!.sdp}` });
  setLocalDescription = async (d: { type: string; sdp: string }) => void (this.localDescription = d);
  setRemoteDescription = async (d: { type: string; sdp: string }) => void (this.remote = d);
  getReceivers = () => [{ getSynchronizationSources: () => [{ audioLevel: this.level }] }];
  addEventListener(): void {}
  close(): void { this.closed = true; }
  turn(state: string): void {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
}

const SERVERS = [{ urls: ['stun:x'] }];
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));

function setup(mic: () => Promise<unknown> = async () => stream) {
  const line = { voice: vi.fn(), signal: vi.fn() };
  const [silence, end] = [vi.fn(), vi.fn()];
  const later: (() => void)[] = [];
  const play = vi.fn(() => silence);
  const tools = { mic, connect: (c: never) => new FakePeer(c), play, meter: () => ({ level: () => 0.3, end }), later: (fn: () => void) => void later.push(fn) } as unknown as VoiceTools;
  const voice = new Voice(line, tools);
  const problems: string[] = [];
  voice.onProblem = (why) => problems.push(why);
  return { voice, line, problems, play, silence, later, end };
}

const track = { enabled: true, stop: vi.fn(), onended: null as (() => void) | null };
const stream = { getAudioTracks: () => [track], getTracks: () => [track] };

beforeEach(() => {
  FakePeer.all = [];
  track.enabled = true;
  track.stop.mockClear();
});

describe('talking in a room', () => {
  it('asks for the microphone only when it is wanted, and tells the room', async () => {
    const mic = vi.fn(async () => stream);
    const { voice, line } = setup(mic);
    voice.room(0, [1]);
    expect(mic).not.toHaveBeenCalled();
    const done = voice.toggle();
    expect(voice.state).toBe('asking');
    await done;
    expect(voice.state).toBe('on');
    expect(line.voice).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('says why when there is no microphone', async () => {
    const { voice, line, problems } = setup(() => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })));
    await voice.toggle();
    expect(voice.state).toBe('off');
    expect(line.voice).not.toHaveBeenCalled();
    expect(problems).toEqual(['denied']);
  });

  it('calls those with a higher seat and waits for the others', async () => {
    const { voice, line } = setup();
    await voice.toggle();
    voice.ice(SERVERS);
    voice.room(1, [0, 1, 3]);
    await settle();
    expect(FakePeer.all.length).toBe(2);
    expect(FakePeer.all[0].config.iceServers).toEqual(SERVERS);
    expect(FakePeer.all[0].tracks).toEqual([track]);
    expect(line.signal).toHaveBeenCalledExactlyOnceWith(3, 'offer', 'offer 1');
    await voice.signal({ from: 3, kind: 'answer', sdp: 'yes' });
    expect(FakePeer.all[1].remote).toEqual({ type: 'answer', sdp: 'yes' });
    await voice.signal({ from: 0, kind: 'offer', sdp: 'hello' });
    await settle();
    expect(line.signal).toHaveBeenLastCalledWith(0, 'answer', 'answer to hello');
    voice.room(1, [0, 1, 3]);
    await settle();
    expect(line.signal, 'nobody is called twice').toHaveBeenCalledTimes(2);
  });

  it('does not connect before the room knows that this one talks', async () => {
    const { voice } = setup();
    await voice.toggle();
    voice.room(1, [0, 3]);
    expect(FakePeer.all.length).toBe(0);
  });

  it('plays what it hears, and tells who speaks', async () => {
    const { voice, play, silence } = setup();
    await voice.toggle();
    voice.room(0, [0, 2]);
    await settle();
    const [peer] = FakePeer.all;
    peer.ontrack!({ streams: ['theirs'] });
    expect(play).toHaveBeenCalledWith('theirs');
    expect(voice.speaking()).toEqual([0]);
    peer.turn('connected');
    peer.level = 0.2;
    expect(voice.speaking()).toEqual([0, 2]);
    voice.room(0, [0]);
    expect(peer.closed).toBe(true);
    expect(silence).toHaveBeenCalled();
  });

  it('can be silent and still listen', async () => {
    const { voice, line } = setup();
    await voice.toggle();
    voice.room(0, [0, 2]);
    await voice.toggle();
    expect(voice.state).toBe('muted');
    expect(track.enabled).toBe(false);
    expect(voice.speaking()).toEqual([]);
    expect(FakePeer.all[0].closed).toBe(false);
    await voice.toggle();
    expect(track.enabled).toBe(true);
    expect(line.voice).toHaveBeenCalledTimes(1);
  });

  it('lets go of the microphone when it is over', async () => {
    const { voice, line, end } = setup();
    await voice.toggle();
    voice.room(0, [0, 2]);
    voice.off();
    expect(end).toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalled();
    expect(FakePeer.all[0].closed).toBe(true);
    expect(line.voice).toHaveBeenLastCalledWith(false);
    expect(voice.state).toBe('off');
  });

  it('lets go of it also when the room was left while it was asked for', async () => {
    let give!: (s: unknown) => void;
    const { voice, line } = setup(() => new Promise((done) => (give = done)));
    const done = voice.toggle();
    voice.off();
    give(stream);
    await done;
    expect(track.stop).toHaveBeenCalled();
    expect(line.voice).not.toHaveBeenCalledWith(true);
    expect(voice.state).toBe('off');
  });

  it('calls again when the way breaks, and gives up after a few times', async () => {
    const { voice, line, later } = setup();
    await voice.toggle();
    voice.room(0, [0, 2]);
    await settle();
    for (let n = 1; n <= 2; n++) {
      FakePeer.all.at(-1)!.turn('failed');
      expect(voice.unreachable()).toEqual([]);
      later.shift()!();
      await settle();
      expect(line.signal).toHaveBeenCalledTimes(n + 1);
    }
    FakePeer.all.at(-1)!.turn('failed');
    expect(later).toEqual([]);
    expect(voice.unreachable()).toEqual([2]);
  });

  it('takes a new call of the same one in place of the old', async () => {
    const { voice, line } = setup();
    await voice.toggle();
    voice.room(3, [1, 3]);
    await voice.signal({ from: 1, kind: 'offer', sdp: 'a' });
    FakePeer.all[0].turn('failed');
    await voice.signal({ from: 1, kind: 'offer', sdp: 'b' });
    expect(FakePeer.all[0].closed).toBe(true);
    expect(voice.unreachable()).toEqual([]);
    expect(line.signal).toHaveBeenLastCalledWith(1, 'answer', 'answer to b');
  });

  it('comes back with the line', async () => {
    const { voice, line } = setup();
    await voice.toggle();
    voice.room(0, [0, 2]);
    voice.lost();
    expect(FakePeer.all[0].closed).toBe(true);
    expect(voice.state).toBe('on');
    voice.back();
    expect(line.voice).toHaveBeenCalledTimes(2);
    voice.room(0, [0, 2]);
    expect(FakePeer.all.length).toBe(2);
  });

  it('hears nobody while it is off', async () => {
    const { voice } = setup();
    await voice.signal({ from: 1, kind: 'offer', sdp: 'a' });
    voice.back();
    expect(FakePeer.all.length).toBe(0);
  });

  it('ends when the microphone is pulled out', async () => {
    const { voice, problems } = setup();
    await voice.toggle();
    track.onended!();
    expect(voice.state).toBe('off');
    expect(problems).toEqual(['gone']);
  });
});
