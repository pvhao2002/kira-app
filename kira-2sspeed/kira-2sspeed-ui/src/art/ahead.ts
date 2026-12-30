type Bytes = Uint8Array<ArrayBuffer>;

/** So many at once: the page itself keeps most of the line. */
const LANES = 3;
/** People leaf through the streets; the one they stay with counts. */
const CALM_MS = 700;

/**
 * Fetches files while nobody waits for them. The browser keeps them (their names carry a hash), so here they are only held
 * until they have arrived.
 */
export class Ahead {
  private readonly done = new Set<string>();
  private readonly way = new Map<string, Promise<Bytes | null>>();
  private queue: string[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly fetchOne: (name: string) => Promise<Bytes>) {}

  /** The most important first. Takes the place of what was wanted before. */
  want(names: readonly string[]): void {
    this.stop();
    this.queue = [...names];
    this.timer = setTimeout(() => this.go(), CALM_MS);
  }

  /** What is on its way still arrives. */
  stop(): void {
    clearTimeout(this.timer);
    this.queue = [];
  }

  /** It has been fetched otherwise. */
  have(name: string): void {
    this.done.add(name);
  }

  /** A file on its way, null once it fails. */
  coming(name: string): Promise<Bytes | null> | undefined {
    return this.way.get(name);
  }

  private go(): void {
    while (this.way.size < LANES && this.queue.length) {
      const name = this.queue.shift()!;
      if (this.done.has(name) || this.way.has(name)) continue;
      this.way.set(name, this.fetchOne(name).then((bytes) => {
        this.done.add(name);
        return bytes;
      }, () => null).finally(() => {
        this.way.delete(name);
        this.go();
      }));
    }
  }
}
