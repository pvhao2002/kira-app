// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { honour, stamp, TITLES } from '../shop/deeds';
import { loadProfile } from '../shop/profile';
import { PLACES } from '../sim/places';
import type { App } from './app';
import { notebookPage, recordPage } from './record';

beforeAll(() => {
  Element.prototype.scrollTo = () => {}; // jsdom has none
});

const app = (): App => ({ profile: loadProfile(null), home: vi.fn(), show: vi.fn(), ahead: vi.fn(), walk: vi.fn() }) as unknown as App;

describe('the record', () => {
  it('shows what is still to be had first, and what somebody is called', () => {
    const a = app();
    a.profile.races = 30;
    honour(a.profile);
    const { el } = recordPage(a);
    const rows = [...el.querySelectorAll('.tasks li')];
    expect(rows).toHaveLength(TITLES.length);
    expect(rows.map((r) => r.classList.contains('full')).lastIndexOf(false)).toBe(TITLES.length - 3);
    expect(el.querySelector('.facts p')?.textContent).toBe('Quen đường');
  });

  it('has a page with the stamps of every street', () => {
    const a = app();
    stamp(a.profile, 0, 2);
    const { el } = notebookPage(a);
    const all = [...el.querySelectorAll('.stamps li')];
    expect(all).toHaveLength(PLACES[0].length);
    expect(all.map((li) => li.classList.contains('on'))).toEqual(PLACES[0].map((_, n) => n === 2));
  });
});
