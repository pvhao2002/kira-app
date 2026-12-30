import { describe, expect, it } from 'vitest';
import { ITEMS, KINDS, type Look } from '../shop/catalog';
import { blinkAt, winkAt } from './crew';
import { PersonUniforms } from './person';
import { slot, VehicleUniforms } from './vehicle';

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
  it('are as tall wherever their name is shown, and no two names alike', () => {
    expect(dressed('Hào').tall).toBe(dressed('Hào', 3).tall);
    const names = ['Hào', 'Tèo', 'Tí', 'Bưởi', 'Khế', 'Dừa', 'Sửu', 'Mít', 'Na', 'Ổi'];
    expect(new Set(names.map((n) => dressed(n).tall)).size).toBe(names.length);
    for (const n of names) expect(Math.abs(dressed(n).tall - 1)).toBeLessThanOrEqual(0.036);
  });

  it('bring the colours of their own clothes along when they ride', () => {
    const colours = ITEMS.who.map((_, who) => {
      const ride = new VehicleUniforms();
      ride.wear(lookOf(0, who));
      return Array.from({ length: 8 }, (_, i) => ride.base[slot(`own${i + 1}`)].toArray().join()).join(' ');
    });
    expect(new Set(colours).size).toBe(ITEMS.who.length);
  });

  it('have light of their own colour behind them: his warm, hers cold, whatever they wear', () => {
    const light = (who: number, wear: number) => dressed('Hào', wear, who).edge.map((c) => c.toArray());
    const [[red, , blue]] = light(0, 0);
    expect(red, 'orange on his left').toBeGreaterThan(4 * blue);
    for (const [r, , b] of light(1, 0)) expect(b, 'blue and violet on both sides of her').toBeGreaterThan(r);
    for (const who of ITEMS.who.keys()) for (let wear = 1; wear < ITEMS.wear.length; wear++) expect(light(who, wear)).toEqual(light(who, 0));
  });

  it('change that light when he becomes she', () => {
    const u = dressed('Hào', 0, 0);
    u.wear(lookOf(0, 1), 'Hào');
    expect(u.edge.map((c) => c.toArray())).toEqual(dressed('Hào', 0, 1).edge.map((c) => c.toArray()));
  });

  it('put on what they bought', () => {
    for (const who of ITEMS.who.keys()) {
      const seen = new Set<string>();
      ITEMS.wear.forEach((item, i) => {
        const { jacket } = dressed('Hào', i, who);
        expect(jacket.w, item.name).toBe(item.leather ? 1 : 0);
        seen.add(jacket.toArray().join());
      });
      expect(seen.size).toBe(ITEMS.wear.length);
    }
  });

  it('wear their own colours until then, on foot and on the road: he dark and a white helmet, she pink and a black one', () => {
    expect(ITEMS.wear[0]).toMatchObject({ price: 0, color: null });
    const ride = (who: number) => {
      const u = new VehicleUniforms();
      u.wear(lookOf(0, who));
      return u.base;
    };
    const [his, hers] = [0, 1].map((who) => dressed('Hào', 0, who).jacket);
    expect(Math.min(hers.x, hers.z), 'pink').toBeGreaterThan(8 * hers.y);
    expect(Math.max(his.x, his.y, his.z), 'dark').toBeLessThan(0.05);
    [his, hers].forEach((jacket, who) => expect(ride(who)[slot('jacket')]).toMatchObject({ x: jacket.x, y: jacket.y, z: jacket.z }));
    expect(ride(0)[slot('helmet')].x, 'white').toBeGreaterThan(0.7);
    expect(ride(1)[slot('helmet')].x, 'black').toBeLessThan(0.03);
  });
});
