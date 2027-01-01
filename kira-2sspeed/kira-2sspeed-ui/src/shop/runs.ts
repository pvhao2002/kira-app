import { runFrom, type Run } from '../net/api';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Apart from the profile, which is written after every change: a run is some tens of kilobytes. */
const key = (map: number, laps: number): string => `kira-2sspeed:run:${map}:${laps}`;

/** The own fastest run over that distance, or null. Whether the road is still the same is for `usable` to say. */
export function bestRun(store: Store | null, map: number, laps: number): Run | null {
  try {
    const run = runFrom(JSON.parse(store?.getItem(key(map, laps)) ?? 'null'));
    return run?.map === map && run.laps === laps ? run : null;
  } catch {
    return null; // blocked storage or broken JSON
  }
}

/** Keeps it if it is the fastest. */
export function keepRun(store: Store | null, run: Run): void {
  const old = bestRun(store, run.map, run.laps);
  if (old && Math.abs(old.road - run.road) < 50 && old.ms <= run.ms) return;
  try {
    store?.setItem(key(run.map, run.laps), JSON.stringify(run));
  } catch {
    // No room: there is no vehicle to race against, and that is all.
  }
}
