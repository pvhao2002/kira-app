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

  it('has a button on either side that goes to the stone before and after', () => {
    const seen: string[] = [];
    const { el } = stones(at('dong-khoi'), {}, (map) => seen.push(MAPS[map].id), false);
    const [before, after] = el.querySelectorAll<HTMLElement>('.turn');
    expect([before, after].map((b) => b.getAttribute('aria-label'))).toEqual(['Đường trước', 'Đường kế']);
    after.click();
    before.click();
    before.click();
    expect(seen).toEqual(['ben-thanh', 'dong-khoi', 'nguyen-hue']);
  });

  it('takes the arrows to the sides unless something else has the keyboard', () => {
    const seen: string[] = [];
    const row = stones(at('dong-khoi'), {}, (map) => seen.push(MAPS[map].id), false);
    const [start, other] = [document.createElement('button'), document.createElement('button')];
    document.body.replaceChildren(row.el, start, other);
    const press = (key: string): boolean => {
      const e = new KeyboardEvent('keydown', { key, cancelable: true });
      row.key(e, start);
      return e.defaultPrevented;
    };
    start.focus();
    expect([press('ArrowRight'), press('ArrowDown'), seen.length]).toEqual([true, false, 1]);
    row.el.querySelector<HTMLElement>('.stone[aria-checked="true"]')!.focus();
    expect([press('ArrowRight'), seen.length]).toEqual([true, 2]);
    expect((document.activeElement as HTMLElement).getAttribute('aria-checked')).toBe('true');
    other.focus();
    expect([press('ArrowLeft'), seen.length]).toEqual([false, 2]);
  });

  it('goes sideways with the wheel of a mouse, and leaves the wheel alone where nothing is left to see', () => {
    const { el } = stones(0, {}, () => {});
    const row = el.querySelector<HTMLElement>('.stones')!;
    let [wide, left] = [500, 0];
    Object.defineProperties(row, { scrollWidth: { get: () => wide }, clientWidth: { value: 300 }, scrollLeft: { get: () => left, set: (v: number) => (left = v) } });
    const turn = (deltaY: number, deltaX = 0): boolean => {
      const e = new WheelEvent('wheel', { deltaY, deltaX, cancelable: true });
      row.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect([turn(80), left]).toEqual([true, 80]);
    expect([turn(2, 50), left]).toEqual([false, 80]);
    wide = 300;
    expect([turn(80), left]).toEqual([false, 80]);
  });

  it('comes round through the one that leaves it to chance', () => {
    const seen: number[] = [];
    const row = stones(MAPS.length - 1, {}, (map) => seen.push(map));
    row.move(1);
    row.move(1);
    expect(seen).toEqual([RANDOM, 0]);
  });
});
