import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../sim/passers';
import { REGULARS } from '../sim/regulars';
import { MAPS } from '../sim/maps';
import { CALLED, lineFor, LOCAL } from './talk';

describe('what people say', () => {
  it('everybody has a name and more than one thing to say', () => {
    for (const who of [...PEOPLE, ...REGULARS]) {
      expect(CALLED[who]).toBeTruthy();
      const said = new Set(Array.from({ length: 40 }, (_, n) => lineFor(who, 'pho-co', n)));
      expect(said.size, who).toBeGreaterThan(3);
      for (const line of said) expect(line.length).toBeLessThan(95);
    }
  });

  it('knows every street', () => {
    for (const { id } of MAPS) expect(LOCAL[id]?.length, id).toBeGreaterThan(1);
  });
});
