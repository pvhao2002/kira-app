import { describe, expect, it } from 'vitest';
import { dayOf } from '../shop/daily';
import { tetOn } from './season';

const on = (date: string): boolean => tetOn(dayOf(Date.parse(`${date}T12:00:00+07:00`)));

describe('Tết', () => {
  it('is from four weeks before the first day of the lunar year to half a month after', () => {
    expect(on('2027-01-08')).toBe(false);
    expect(on('2027-01-09')).toBe(true);
    expect(on('2027-02-06')).toBe(true);
    expect(on('2027-02-21')).toBe(true);
    expect(on('2027-02-22')).toBe(false);
  });

  it('is known for the next years', () => {
    for (const first of ['2028-01-26', '2029-02-13', '2030-02-02', '2031-01-23']) expect(on(first), first).toBe(true);
    expect(on('2028-06-01')).toBe(false);
  });

  it('starts before the new year when it comes early', () => {
    expect(on('2027-12-29')).toBe(true);
    expect(on('2027-12-28')).toBe(false);
  });
});
