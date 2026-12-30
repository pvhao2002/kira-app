// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { DRIVERS, STATS } from '../shop/drivers';
import { loadProfile } from '../shop/profile';
import type { App } from './app';
import { driverPage } from './drivers';

function open(who: number) {
  const profile = loadProfile(null);
  const { look } = profile;
  look[6] = who;
  const app = { profile, save: vi.fn(), online: { look: vi.fn() } };
  const next = vi.fn();
  const back = vi.fn();
  const page = driverPage(app as unknown as App, next, back);
  const cards = [...page.el.querySelectorAll<HTMLElement>('[role="radio"]')];
  const press = (key: string): KeyboardEvent => {
    const e = new KeyboardEvent('keydown', { key, cancelable: true });
    page.key!(e);
    return e;
  };
  return { app, look, page, next, back, cards, press, checked: () => cards.flatMap((c, i) => (c.getAttribute('aria-checked') === 'true' ? [i] : [])) };
}

describe('the page where the driver is chosen', () => {
  it('shows all of them with their names, what they are good at and their figures', () => {
    const { cards } = open(0);
    expect(cards).toHaveLength(DRIVERS.length);
    cards.forEach((card, i) => {
      const { name, role, stats } = DRIVERS[i];
      expect(card.textContent).toContain(name);
      expect(card.textContent).toContain(role);
      const bars = [...card.querySelectorAll<HTMLElement>('.bar')];
      expect(bars.map((b) => b.style.getPropertyValue('--value'))).toEqual(STATS.map(({ key }) => String(stats[key] / 100)));
      for (const { key, label } of STATS) expect(card.getAttribute('aria-label')).toContain(`${label} ${stats[key]}`);
    });
  });

  it('opens on the one who drove last', () => {
    expect(open(0).checked()).toEqual([0]);
    expect(open(1).checked()).toEqual([1]);
  });

  it('takes the one that is clicked, keeps it and tells the room', () => {
    const { app, look, cards, checked } = open(0);
    cards[1].click();
    expect(look).toEqual([0, 0, 0, 0, 0, 0, 1]);
    expect(checked()).toEqual([1]);
    expect(app.save).toHaveBeenCalledTimes(1);
    expect(app.online.look).toHaveBeenCalledWith(look);
    cards[1].click();
    expect(app.save).toHaveBeenCalledTimes(1);
  });

  it('listens to the arrows left and right, and to no other key', () => {
    const { look, press, checked } = open(0);
    expect(press('ArrowRight').defaultPrevented).toBe(true);
    expect(checked()).toEqual([1]);
    for (let i = 0; i < DRIVERS.length; i++) press('ArrowRight');
    expect(checked()).toEqual([DRIVERS.length - 1]);
    for (let i = 0; i < DRIVERS.length; i++) press('ArrowLeft');
    expect(checked()).toEqual([0]);
    expect(press('d').defaultPrevented).toBe(false);
    expect(look[6]).toBe(0);
  });

  it('goes on with the button or F5, and back without', () => {
    const { page, next, back } = open(1);
    (page.focus as HTMLButtonElement).click();
    expect(next).toHaveBeenCalledTimes(1);
    page.ready!();
    expect(next).toHaveBeenCalledTimes(2);
    page.back!();
    expect(back).toHaveBeenCalledTimes(1);
  });
});
