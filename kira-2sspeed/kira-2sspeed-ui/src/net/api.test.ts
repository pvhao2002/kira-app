import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAPS, trackOf } from '../sim/maps';
import { getRun, getTop, pack, postRun, postTop, unpack, usable, type Run } from './api';
import { Recorder } from './ghost';

const run: Run = { map: 0, laps: 2, ms: 65_123, name: 'Hào', look: [5, 0, 0, 0, 0, 0, 1], road: 133_200, path: 'AAAA' };
const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());

describe('runs on their way', () => {
  it('survive as text, however long', () => {
    const bytes = Uint8Array.from({ length: 60_012 }, (_, i) => (i * 31) & 255);
    expect(unpack(pack(bytes))).toEqual(bytes);
    expect(unpack('*')).toEqual(new Uint8Array(0));
  });

  it('are asked for by a clean id only', async () => {
    answer(200, run);
    expect(await getRun('abcd2345')).toEqual(run);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/runs/ABCD2345');
    expect(await getRun('../top')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('are null when gone or odd, and an error when there is no line', async () => {
    answer(404, {});
    expect(await getRun('ABCD2345')).toBeNull();
    for (const odd of [null, {}, { ...run, map: 99 }, { ...run, ms: 'x' }, { ...run, look: [1] }, { ...run, name: '' }]) {
      answer(200, odd);
      expect(await getRun('ABCD2345')).toBeNull();
    }
    answer(500, {});
    await expect(getRun('ABCD2345')).rejects.toThrow();
  });

  it('get an id, and a place in the table', async () => {
    answer(200, { id: 'ABCD2345' });
    expect(await postRun(run)).toBe('ABCD2345');
    answer(200, { rank: 3 });
    expect(await postTop(run, 'rider-0123456789', 'race')).toBe(3);
    answer(429, {});
    await expect(postRun(run)).rejects.toThrow();
  });

  it('table rows that make no sense are left out', async () => {
    const row = { name: 'Hào', look: [5, 0, 0, 0, 0, 0, 1], ms: 60_000, run: 'ABCD2345', own: true };
    answer(200, { week: '2026-12-28', rows: [row, { name: 1 }, { ...row, run: '../x' }] });
    expect(await getTop(0, 'rider-0123456789', 'race')).toEqual({ week: '2026-12-28', rows: [{ ...row, points: 0 }] });
  });

  it('drift points have a table of their own, and nobody races against its rows', async () => {
    const row = { name: 'Hào', look: [5, 0, 0, 0, 0, 0, 1], ms: 60_000, run: '', points: 4200, own: true };
    answer(200, { week: '2026-12-28', rows: [row, { ...row, points: 0 }, { ...row, points: 'x' }] });
    expect(await getTop(3, 'rider-0123456789', 'drift')).toEqual({ week: '2026-12-28', rows: [row] });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/top/drift/3');
    answer(200, { rank: 2 });
    expect(await postTop({ ...run, points: 4200 }, 'rider-0123456789', 'drift')).toBe(2);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/top/drift');
  });

  it('so does the rush hour', async () => {
    answer(200, { rank: 1 });
    await postTop({ ...run, points: 900 }, 'rider-0123456789', 'rush');
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/top/rush');
    answer(200, { week: '', rows: [] });
    await getTop(2, 'rider-0123456789', 'rush');
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/top/rush/2');
  });
});

it('a run of a road that was rebuilt is not driven again', () => {
  const track = trackOf(0);
  const recorder = new Recorder();
  const still = { x: track.x[0], y: 0, z: track.z[0], yaw: 0, dir: 0, speed: 0, steer: 0, vy: 0, airborne: false, drifting: false, driftSide: 1, nitroT: 0, boostT: 0, road: 0 };
  for (let ms = 0; ms < 5000; ms += 50) recorder.note(still, ms);
  const good: Run = { ...run, road: Math.round(track.length * 100), path: pack(recorder.path()) };
  expect(usable(good)).toBe(true);
  expect(usable({ ...good, road: good.road + 400 })).toBe(false);
  expect(usable({ ...good, path: 'AAAA' })).toBe(false);
  expect(MAPS[0].laps).toBe(2);
});
