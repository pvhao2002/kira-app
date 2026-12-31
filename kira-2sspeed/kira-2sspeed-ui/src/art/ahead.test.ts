import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAPS } from '../sim/maps';
import { Ahead } from './ahead';
import { filesFor, loadStreet, WHO } from './load';

type Done = { name: string; ok(size?: number): void; fail(): void };

function setup() {
  const asked: Done[] = [];
  const fetchOne = vi.fn((name: string) => new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    asked.push({ name, ok: (size = 1) => resolve(new Uint8Array(size)), fail: () => reject(new Error('no line')) });
  }));
  const ahead = new Ahead(fetchOne);
  const names = (): string[] => asked.map((a) => a.name);
  const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);
  const calm = (): Promise<unknown> => vi.advanceTimersByTimeAsync(1000);
  return { ahead, asked, names, settle, calm };
}

describe('files fetched before they are needed', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('waits for a quiet moment, then takes a few at a time, in order', async () => {
    const { ahead, asked, names, settle, calm } = setup();
    ahead.want(['a', 'b', 'c', 'd', 'e']);
    await settle();
    expect(names()).toEqual([]);
    await calm();
    expect(names()).toEqual(['a', 'b', 'c']);
    asked[1].ok();
    await settle();
    expect(names()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('forgets what is no longer wanted: somebody leafing through the streets does not fetch them all', async () => {
    const { ahead, names, calm } = setup();
    ahead.want(['street 1']);
    ahead.want(['street 2']);
    ahead.want(['street 3']);
    await calm();
    expect(names()).toEqual(['street 3']);
  });

  it('fetches nothing twice', async () => {
    const { ahead, asked, names, settle, calm } = setup();
    ahead.have('loaded by a race');
    ahead.want(['a', 'loaded by a race']);
    await calm();
    ahead.want(['a', 'b']);
    await calm();
    asked[0].ok();
    await settle();
    ahead.want(['a', 'b']);
    await calm();
    expect(names()).toEqual(['a', 'b']);
  });

  it('hands over what is on its way, and starts nothing more once a race loads', async () => {
    const { ahead, asked, names, settle, calm } = setup();
    ahead.want(['a', 'b', 'c', 'd']);
    await calm();
    ahead.stop();
    const a = ahead.coming('a');
    asked[0].ok(7);
    await settle();
    expect((await a)?.length).toBe(7);
    expect(ahead.coming('a')).toBeUndefined(); // the browser keeps it from here on
    expect(ahead.coming('d')).toBeUndefined();
    expect(names()).toEqual(['a', 'b', 'c']);
  });

  it('leaves a file that failed to those who need it, and goes on', async () => {
    const { ahead, asked, names, settle, calm } = setup();
    ahead.want(['a', 'b', 'c', 'd']);
    await calm();
    const a = ahead.coming('a');
    asked[0].fail();
    await settle();
    expect(await a).toBeNull();
    expect(names()).toContain('d');
    asked.forEach((one) => one.ok());
    await settle();
    ahead.want(['a']);
    await calm();
    expect(names().filter((n) => n === 'a')).toHaveLength(2);
  });
});

describe('the files of a race', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('are exactly those that every street asks for', async () => {
    const got = new Set<string>();
    vi.stubGlobal('fetch', async (url: string) => {
      const name = url.split('?')[0].replace(/^.*\/src\/art\//, '');
      got.add(name);
      return new Response(new Uint8Array(readFileSync(fileURLToPath(new URL(name, import.meta.url)))));
    });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 2, height: 2, close() {} }));
    for (const { id } of MAPS) {
      const planned = filesFor(id, 0).filter((n) => n.startsWith('streets/'));
      got.clear(); // what all streets share is asked for by the first one
      await loadStreet(id, 2);
      for (const name of got) expect(planned, id).toContain(name);
      const own = (names: Iterable<string>): string[] => [...names].filter((n) => n.startsWith(`streets/${id}.`)).sort();
      expect(own(planned)).toEqual(own(got));
    }
  });

  it('begin with the street, when it is known', () => {
    expect(filesFor('nguyen-hue', 1)[0]).toBe('streets/nguyen-hue.bin');
    expect(filesFor(null, 1).some((n) => n.includes('nguyen-hue'))).toBe(false);
  });

  it('come with nobody but the driver the player chose: eleven on six vehicles would be megabytes', () => {
    for (const who of WHO) {
      const [lo, hi] = ['lo', 'hi'].map((level) => filesFor('nguyen-hue', 2, who).filter((n) => n.endsWith(`.${level}.bin`)));
      for (const list of [lo, hi]) {
        expect(list, who).toHaveLength(12);
        expect(list.filter((n) => n.includes(`.${who}.`)), who).toHaveLength(6);
      }
    }
  });

  it('come with every vehicle in full detail only for a fast machine whose street is known', () => {
    const fine = (id: string | null, detail: number): number => filesFor(id, detail).filter((n) => n.endsWith('.hi.bin')).length;
    expect([fine('nguyen-hue', 2), fine('nguyen-hue', 1), fine(null, 2)]).toEqual([12, 0, 0]);
  });
});
