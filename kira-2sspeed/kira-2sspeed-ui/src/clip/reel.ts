/** What phones and the places where clips are shown like best comes first. */
const FORMATS = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

/** What this browser can write, null when it cannot make films at all. */
export function clipFormat(can: ((type: string) => boolean) | undefined = globalThis.MediaRecorder?.isTypeSupported.bind(MediaRecorder)): string | null {
  if (!can || !('captureStream' in HTMLCanvasElement.prototype)) return null;
  return FORMATS.find((f) => can(f)) ?? null;
}

export const endingOf = (type: string): string => (type.startsWith('video/mp4') ? 'mp4' : 'webm');

/** Films what is painted on a canvas, together with a sound. */
export class Reel {
  private readonly recorder: MediaRecorder;
  private readonly parts: Blob[] = [];
  private readonly tracks: MediaStreamTrack[];

  constructor(canvas: HTMLCanvasElement, sound: MediaStream | null, private readonly format: string) {
    const picture = canvas.captureStream(30);
    const stream = new MediaStream([...picture.getVideoTracks(), ...(sound?.getAudioTracks() ?? [])]);
    this.tracks = picture.getTracks();
    this.recorder = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 7_000_000, audioBitsPerSecond: 128_000 });
    this.recorder.ondataavailable = (e) => void (e.data.size && this.parts.push(e.data));
  }

  start(): void {
    this.recorder.start(1000);
  }

  /** Nothing is filmed while the page is out of sight. */
  set hold(on: boolean) {
    const { recorder } = this;
    if (on && recorder.state === 'recording') recorder.pause();
    else if (!on && recorder.state === 'paused') recorder.resume();
  }

  /** The film. */
  async stop(): Promise<Blob> {
    const { recorder, parts, format } = this;
    await new Promise<void>((done, lost) => {
      recorder.onstop = () => done();
      recorder.onerror = () => lost(new Error('film'));
      recorder.stop();
    });
    this.drop();
    return new Blob(parts, { type: format.split(';')[0] });
  }

  /** Away with it. */
  drop(): void {
    if (this.recorder.state !== 'inactive') this.recorder.stop();
    for (const t of this.tracks) t.stop();
  }
}
