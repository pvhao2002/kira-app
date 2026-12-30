// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { RANDOM } from '../party';
import { MAPS } from '../sim/maps';
import { stones } from './parts';

beforeAll(() => {
  Element.prototype.scrollTo = () => {}; // jsdom has none
});

const at = (id: string): number => MAPS.findIndex((m) => m.id === id);

describe('the row of kilometre stones', () => {
  it('goes on with the arrows to the stone that stands next, and past the end to the next group', () => {
    const seen: string[] = [];
    const row = stones(at('bach-dang'), {}, (map) => seen.push(map === RANDOM ? '?' : MAPS[map].id));
    const group = (): string | undefined => row.el.querySelector('.choices [aria-checked="true"], [aria-checked="true"]:not(.stone)')?.textContent ?? undefined;
    expect(group()).toBe('Sài Gòn');
    row.move(1);
    expect([seen.at(-1), group()]).toEqual(['thai-van-lung', 'Sài Gòn']);
    row.move(1);
    expect([seen.at(-1), group()]).toEqual(['ho-guom', 'Hà Nội']);
    row.move(-1);
    expect(seen.at(-1)).toBe('thai-van-lung');
  });

  it('gives each end of a road across the city a line of its own', () => {
    const { el } = stones(RANDOM, {}, () => {});
    const linesOf = (id: string): string[] => [...el.querySelectorAll('.stone:not(.lot) .name')[at(id)].childNodes].map((n) => n.textContent || n.nodeName);
    expect(linesOf('tan-son-nhat')).toEqual(['Tân Sơn Nhất –', 'BR', 'Quận 7']);
    expect(linesOf('ho-guom')).toEqual(['Hồ Gươm']);
    expect(linesOf('uit')).toEqual(['UIT – KTX B –', 'BR', 'KTX A']);
  });

  it('comes round through the one that leaves it to chance', () => {
    const seen: number[] = [];
    const row = stones(MAPS.length - 1, {}, (map) => seen.push(map));
    row.move(1);
    row.move(1);
    expect(seen).toEqual([RANDOM, 0]);
  });
});
