// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { loadProfile } from '../shop/profile';
import type { App } from './app';
import { DRIVERS } from '../shop/drivers';
import { homePage, namePage } from './menu';

const app = (): App => ({ profile: { ...loadProfile({ getItem: () => null, setItem: () => {} } as unknown as Storage), name: 'Hào' }, quick: vi.fn(), home: vi.fn() }) as unknown as App;

describe('the front page', () => {
  it('has one button that goes straight to a race, and it is the first the keyboard gets to', () => {
    const a = app();
    const page = homePage(a);
    expect(page.focus?.textContent).toContain('Đua ngay');
    page.focus!.click();
    expect(a.quick).toHaveBeenCalledOnce();
  });

  it('leaves the arrows to the choice between its buttons', () => {
    expect(homePage(app()).key).toBeUndefined();
  });
});

describe('the page for the name', () => {
  const open = () => {
    const profile = loadProfile(null);
    const model = vi.fn();
    const page = namePage({ profile, save: vi.fn(), home: vi.fn(), garage: { model } } as unknown as App, vi.fn());
    const shown = () => page.el.querySelector('.who output')!.textContent;
    const step = (label: string): void => page.el.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click();
    return { page, profile, model, shown, step };
  };

  it('names one driver at a time, however many there are, and goes round all of them', () => {
    const { page, shown, step, model } = open();
    expect(page.el.querySelectorAll('.who button')).toHaveLength(2);
    DRIVERS.forEach(({ name, role }, who) => {
      expect(shown()).toBe(name + role);
      expect(model.mock.lastCall![0].look[6]).toBe(who);
      step('Người kế');
    });
    expect(shown()).toContain(DRIVERS[0].name);
    step('Người trước');
    expect(shown()).toContain(DRIVERS.at(-1)!.name);
  });

  it('keeps the driver only together with the name', () => {
    const { page, profile, step } = open();
    step('Người kế');
    expect(profile.look[6]).toBe(0);
    page.el.querySelector<HTMLInputElement>('#name')!.value = 'Hào';
    page.el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(profile.look[6]).toBe(1);
  });
});
