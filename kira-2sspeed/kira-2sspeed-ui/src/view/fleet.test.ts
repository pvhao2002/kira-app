import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Texture } from 'three';
import { describe, expect, it } from 'vitest';
import type { VehicleArt, Who } from '../art/load';
import { unpack } from '../art/unpack';
import { CARS, KINDS, type Look } from '../shop/catalog';
import { air } from './air';
import { Fleet } from './fleet';

const read = (name: string) => unpack<object>(new Uint8Array(gunzipSync(readFileSync(new URL(`../art/vehicles/${name}.bin`, import.meta.url)))));
const { model } = CARS[0];
const art = (level: 'hi' | 'lo', ...whos: Who[]): VehicleArt => ({ pack: read(`${model}.${level}`), riders: new Map(whos.map((w) => [w, read(`${model}.${w}.${level}`)])) });
const driven = (who: number): { name: string; look: Look } => ({ name: 'Hào', look: KINDS.map((k) => (k === 'who' ? who : 0)) as Look });

describe('everybody on the road', () => {
  it('gets there though somebody else on the same vehicle came in light detail only', () => {
    const garage = { hi: new Map([[model, art('hi', 'nam')]]), lo: new Map([[model, art('lo', 'nam', 'akari')]]) };
    const fleet = new Fleet([driven(0), driven(3)], garage, 1, air(), false, new Texture(), null);
    const parts = fleet.group.children.slice(0, 2).map((g) => g.children.length);
    // The light one, the farthest one, and for the first of them the full one too.
    expect(parts[0]).toBeGreaterThan(parts[1]);
    fleet.dispose();
  });
});
