import { describe, expect, it } from 'vitest';
import { ITEMS, KINDS, type Look } from '../shop/catalog';
import { blinkAt, winkAt } from './crew';
import { PersonUniforms } from './person';
import { seedOf } from './taste';
import { VehicleUniforms } from './vehicle';

const lookOf = (wear: number, who: number): Look => {
  const look = KINDS.map(() => 0) as Look;
  look[KINDS.indexOf('wear')] = wear;
  look[KINDS.indexOf('who')] = who;
  return look;
};
const dressed = (name: string, wear = 0, who = 0): PersonUniforms => {
  const u = new PersonUniforms(20, { eye: [0.026, 1.5, 0.1], lid: 1.3 });
  u.wear(lookOf(wear, who), name);
  return u;
};
const face = (u: PersonUniforms): string => [u.tone, u.hair, u.legs, u.top].map((v) => v.toArray().join()).join(' ') + u.tall;

describe('eyes', () => {
  it('blink now and then, not together, and are open nearly all the time', () => {
    for (const place of [0, 1, 5]) {
      const seen = Array.from({ length: 6000 }, (_, i) => blinkAt(i / 100, place));
      expect(Math.max(...seen)).toBe(1);
      expect(Math.min(...seen)).toBe(0);
      expect(seen.filter((q) => q > 0).length / seen.length).toBeLessThan(0.1);
    }
    expect(blinkAt(0.08, 0)).not.toBe(blinkAt(0.08, 1));
  });

  it('wink once she is ready, he never', () => {
    expect(winkAt('nu', 'ready', 0.5)).toBe(1);
    expect(winkAt('nu', 'ready', 2)).toBe(0);
    expect(winkAt('nu', 'dance', 0.5)).toBe(0);
    expect(winkAt('nam', 'ready', 0.5)).toBe(0);
  });
});

describe('people of a room', () => {
  it('look the same wherever their name is shown', () => {
    expect(seedOf('Hào')).toBe(seedOf('Hào'));
    expect(face(dressed('Hào'))).toBe(face(dressed('Hào', 3)));
  });

  it('are no twins', () => {
    const names = ['Hào', 'Tèo', 'Tí', 'Bưởi', 'Khế', 'Dừa', 'Sửu', 'Mít', 'Na', 'Ổi'];
    for (const who of [0, 1]) expect(new Set(names.map((n) => face(dressed(n, 0, who)))).size).toBe(names.length);
    for (const n of names) expect(Math.abs(dressed(n).tall - 1)).toBeLessThanOrEqual(0.036);
  });

  it('keep hair and trousers when they ride', () => {
    for (const who of [0, 1]) {
      for (const name of ['Hào', 'Tèo', 'Na', 'Mít']) {
        const foot = dressed(name, 0, who);
        const ride = new VehicleUniforms();
        ride.wear(lookOf(0, who), name);
        const worn = (c: { x: number; y: number; z: number }) => ride.base.some((b) => b.x === c.x && b.y === c.y && b.z === c.z);
        expect(worn(foot.hair), `${name}: hair`).toBe(true);
        expect(worn(foot.tips), `${name}: tips`).toBe(true);
        expect(worn(foot.legs), `${name}: trousers`).toBe(true);
      }
    }
  });

  it('put on what they bought', () => {
    const seen = new Set<string>();
    ITEMS.wear.forEach((item, i) => {
      const { jacket } = dressed('Hào', i);
      expect(jacket.w, item.name).toBe(item.leather ? 1 : 0);
      seen.add(jacket.toArray().join());
    });
    expect(seen.size).toBe(ITEMS.wear.length);
  });
});
