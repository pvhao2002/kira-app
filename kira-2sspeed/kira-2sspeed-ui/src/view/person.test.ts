import { describe, expect, it } from 'vitest';
import { ITEMS, KINDS, type Look } from '../shop/catalog';
import { PersonUniforms, seedOf } from './person';

const dressed = (name: string, wear = 0): PersonUniforms => {
  const look = KINDS.map(() => 0) as Look;
  look[KINDS.indexOf('wear')] = wear;
  const u = new PersonUniforms(20);
  u.wear(look, name);
  return u;
};
const face = (u: PersonUniforms): string => [u.tone, u.hair, u.legs, u.top].map((v) => v.toArray().join()).join(' ') + u.tall;

describe('people of a room', () => {
  it('look the same wherever their name is shown', () => {
    expect(seedOf('Hào')).toBe(seedOf('Hào'));
    expect(face(dressed('Hào'))).toBe(face(dressed('Hào', 3)));
  });

  it('are no twins', () => {
    const names = ['Hào', 'Tèo', 'Tí', 'Bưởi', 'Khế', 'Dừa', 'Sửu', 'Mít', 'Na', 'Ổi'];
    expect(new Set(names.map((n) => face(dressed(n)))).size).toBe(names.length);
    for (const n of names) expect(Math.abs(dressed(n).tall - 1)).toBeLessThanOrEqual(0.036);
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
