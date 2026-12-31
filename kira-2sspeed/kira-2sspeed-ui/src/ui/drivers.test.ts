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
  it('shows a face and a name for all of them, and says the rest to who cannot see', () => {
    const { cards } = open(0);
    expect(cards).toHaveLength(DRIVERS.length);
    cards.forEach((card, i) => {
      const { name, role, stats } = DRIVERS[i];
      expect(card.textContent).toBe(name);
      expect(card.querySelectorAll('img')).toHaveLength(1);
      expect(card.getAttribute('aria-label')).toContain(role);
      for (const { key, label } of STATS) expect(card.getAttribute('aria-label')).toContain(`${label} ${stats[key]}`);
    });
  });

  it('shows only the chosen one large, with what they are good at and their figures', () => {
    const { page, cards } = open(0);
    DRIVERS.forEach(({ name, role, stats }, who) => {
      cards[who].click();
      const large = page.el.querySelectorAll<HTMLElement>('.racer');
      expect(large).toHaveLength(1);
      expect(large[0].dataset.who).toBe(String(who));
      expect(large[0].querySelector('b')!.textContent).toBe(name);
      expect(large[0].querySelector('small')!.textContent).toBe(role);
      const bars = [...large[0].querySelectorAll<HTMLElement>('.bar')];
      expect(bars.map((b) => b.style.getPropertyValue('--value'))).toEqual(STATS.map(({ key }) => String(stats[key] / 100)));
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

  it('listens to the arrows left and right, round and round, and to no other key', () => {
    const { look, press, checked } = open(0);
    expect(press('ArrowRight').defaultPrevented).toBe(true);
    expect(checked()).toEqual([1]);
    press('ArrowLeft');
    press('ArrowLeft');
    expect(checked()).toEqual([DRIVERS.length - 1]);
    press('ArrowRight');
    expect(checked()).toEqual([0]);
    expect(press('d').defaultPrevented).toBe(false);
    expect(look[6]).toBe(0);
  });

  it('goes from row to row with the arrows up and down, and out of the board at its edges', () => {
    const { press, checked, cards, page } = open(0);
    document.body.replaceChildren(page.el);
    page.focus!.focus();
    expect(press('ArrowUp').defaultPrevented).toBe(false);
    cards[0].focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(cards[1]);
    expect(press('ArrowUp').defaultPrevented).toBe(false);
    if (DRIVERS.length > 5) {
      press('ArrowDown');
      expect(checked()).toEqual([5]);
      press('ArrowUp');
    }
    expect(checked()).toEqual([1]);
  });

  it('has a button on either side of the large one that goes to the next', () => {
    const { page, checked } = open(0);
    const [before, after] = page.el.querySelectorAll<HTMLElement>('.turn');
    expect([before, after].map((b) => b.getAttribute('aria-label'))).toEqual(['Người trước', 'Người kế']);
    after.click();
    expect(checked()).toEqual([1]);
    before.click();
    before.click();
    expect(checked()).toEqual([DRIVERS.length - 1]);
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
