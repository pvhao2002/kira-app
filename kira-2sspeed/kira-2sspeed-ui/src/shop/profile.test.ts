import { describe, expect, it } from 'vitest';
import { CARS, ITEMS, KINDS, listOf } from './catalog';
import { goalsOf } from '../sim/medals';
import { award, buy, cleanName, equip, forPoints, loadProfile, reward, saveProfile, STORE_KEY, tops, type Profile, skillOf } from './profile';
import { SKILLS } from '../sim/bot';
import { FORM } from '../sim/form';

class MemoryStore {
  data = new Map<string, string>();
  getItem = (k: string): string | null => this.data.get(k) ?? null;
  setItem = (k: string, v: string): void => void this.data.set(k, v);
}
const fresh = (): Profile => loadProfile(new MemoryStore());
const stored = (value: unknown): Profile => {
  const store = new MemoryStore();
  store.setItem(STORE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
  return loadProfile(store);
};

describe('drift points', () => {
  it('are kept when they are the most so far, and outlive a restart', () => {
    const store = new MemoryStore();
    const p = loadProfile(store);
    expect(tops(p, 'drift', 'bui-vien', 4000)).toBe(true);
    expect(tops(p, 'drift', 'bui-vien', 4000)).toBe(false);
    expect(tops(p, 'rush', 'bui-vien', 300)).toBe(true);
    expect(tops(p, 'drift', 'bui-vien', 0)).toBe(false);
    expect(tops(p, 'drift', 'nguyen-hue', 0)).toBe(false);
    saveProfile(store, p);
    expect(loadProfile(store).drift).toEqual({ 'bui-vien': 4000 });
    expect(loadProfile(store).rush).toEqual({ 'bui-vien': 300 });
    expect(stored({ drift: { 'bui-vien': 'x', nowhere: 5 } }).drift).toEqual({});
  });

  it('pay more for more, up to a limit', () => {
    expect(forPoints(0)).toBe(20);
    expect(forPoints(0, false)).toBe(0);
    expect(forPoints(5000)).toBeGreaterThan(forPoints(1000));
    expect(forPoints(1e9)).toBe(400);
  });
});

describe('catalog', () => {
  it('has three scooters and three cars, and the first of every kind is free', () => {
    expect(CARS.map((c) => c.wheels)).toEqual([2, 2, 2, 4, 4, 4]);
    for (const kind of KINDS.filter((k) => k !== 'who')) {
      const list = listOf(kind);
      expect(list[0].price, kind).toBe(0);
      for (const item of list.slice(1)) {
        expect(Number.isInteger(item.price) && item.price > 0, item.name).toBe(true);
      }
      expect(new Set(list.map((i) => i.name)).size).toBe(list.length);
      expect(list.length).toBeLessThanOrEqual(64);
    }
  });

  it('keeps the best car within a few percent of the free one', () => {
    const [free] = CARS;
    for (const car of CARS) {
      expect(car.spec.vMax / free.spec.vMax).toBeLessThanOrEqual(1.055);
      expect(car.spec.vMax).toBeGreaterThanOrEqual(free.spec.vMax);
    }
    expect(ITEMS.paint.length).toBeGreaterThanOrEqual(8);
  });

  it('lets everyone drive as a man or a woman, for nothing', () => {
    expect(ITEMS.who.map((i) => i.name)).toEqual(['Alex', 'Elena', 'Khoa', 'Akari', 'Vy', 'Mia', 'Na', 'Lily', 'Thu', 'Ruby', 'Yuki']);
    const p = fresh();
    for (const who of [1, 0, 1]) {
      expect(equip(p, 'who', who)).toBe(true);
      expect(p.look[KINDS.indexOf('who')]).toBe(who);
    }
    expect(p.coins).toBe(500);
  });
});

describe('a new player', () => {
  it('has 500 coins, the free car and no name yet', () => {
    const p = fresh();
    expect(p.coins).toBe(500);
    expect(p.look).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(p.name).toBe('');
  });
});

describe('buying', () => {
  it('takes the price once and puts the item on', () => {
    const p = fresh();
    p.coins = CARS[1].price + 7;
    expect(buy(p, 'car', 1)).toBe('ok');
    expect(p.coins).toBe(7);
    expect(p.look[0]).toBe(1);
    expect(buy(p, 'car', 1)).toBe('owned');
    expect(p.coins).toBe(7);
  });

  it('refuses when one coin is missing', () => {
    const p = fresh();
    p.coins = CARS[1].price - 1;
    expect(buy(p, 'car', 1)).toBe('poor');
    expect(p.coins).toBe(CARS[1].price - 1);
    expect(p.look[0]).toBe(0);
  });

  it('refuses an item that does not exist', () => {
    const p = fresh();
    p.coins = 1e6;
    for (const index of [-1, 99, 1.5, NaN]) expect(buy(p, 'paint', index)).toBe('poor');
    expect(p.coins).toBe(1e6);
  });

  it('only wears what is owned', () => {
    const p = fresh();
    expect(equip(p, 'wear', 1)).toBe(false);
    p.coins = 1e5;
    buy(p, 'wear', 1);
    expect(equip(p, 'wear', 0)).toBe(true);
    expect(equip(p, 'wear', 1)).toBe(true);
    expect(p.look[5]).toBe(1);
  });
});

describe('coins for a race', () => {
  const win = { distance: 1, online: false, finished: true };

  it('pays more for better places, harder maps and real opponents', () => {
    for (let level = 1; level <= 5; level++) {
      for (let rank = 1; rank < 8; rank++) {
        expect(reward({ ...win, level, rank })).toBeGreaterThan(reward({ ...win, level, rank: rank + 1 }));
      }
    }
    expect(reward({ ...win, level: 5, rank: 1 })).toBeGreaterThan(reward({ ...win, level: 1, rank: 1 }));
    expect(reward({ ...win, level: 3, rank: 1, online: true })).toBe(Math.round(reward({ ...win, level: 3, rank: 1 }) * 1.5));
    expect(reward({ ...win, level: 5, rank: 1, finished: false })).toBe(20);
  });

  it('pays short races less, so nobody farms one-lap wins', () => {
    expect(reward({ ...win, level: 1, rank: 1, distance: 1 / 3 })).toBeLessThan(0.4 * reward({ ...win, level: 1, rank: 1 }));
    expect(reward({ ...win, level: 1, rank: 1, distance: 5 })).toBeLessThanOrEqual(2 * reward({ ...win, level: 1, rank: 1 }));
  });

  it('makes the first car a short-term and the last a long-term goal', () => {
    const typical = reward({ ...win, level: 3, rank: 1 });
    expect(CARS[1].price / typical).toBeGreaterThanOrEqual(4);
    expect(CARS[1].price / typical).toBeLessThanOrEqual(8);
    const top = Math.max(...CARS.map((c) => c.price));
    expect(top / typical).toBeGreaterThanOrEqual(40);
    expect(top / typical).toBeLessThanOrEqual(90);
  });

  it('is added together with a best time', () => {
    const p = fresh();
    expect(award(p, 'nguyen-hue', 130, 80_000)).toMatchObject({ record: true });
    expect(award(p, 'nguyen-hue', 130, 81_000)).toMatchObject({ record: false });
    expect(award(p, 'nguyen-hue', 20, null)).toMatchObject({ record: false });
    expect(p.coins).toBe(500 + 280);
    expect(p.best['nguyen-hue']).toBe(80_000);
  });
});

describe('names', () => {
  it('accepts Vietnamese in either form, and emoji', () => {
    expect(cleanName('  Hào  ')).toBe('Hào');
    expect(cleanName('Ha\u0300o')).toBe('Hào');
    expect(cleanName('Nguyễn  Văn\tA')).toBe('Nguyễn Văn A');
    expect(cleanName('👨‍👩‍👧‍👦 nhà tao')).toBe('👨‍👩‍👧‍👦 nhà tao');
    expect(cleanName('Đường Tăng 12345')).toBe('Đường Tăng 12345');
  });

  it('refuses empty, invisible and endless ones', () => {
    for (const bad of ['', '   ', '\u200b\u200b', '\u202e', 'a'.repeat(17), 'x' + '\u0301'.repeat(60)]) {
      expect(cleanName(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('drops characters that rewrite the text around them, and keeps markup as plain text', () => {
    expect(cleanName('ab\u202ecd')).toBe('abcd');
    expect(cleanName('<b>Hào</b>')).toBe('<b>Hào</b>');
  });
});

describe('saving', () => {
  it('survives a round trip', () => {
    const store = new MemoryStore();
    const p = loadProfile(store);
    p.name = 'Hào';
    p.coins = 5000;
    buy(p, 'smoke', 2);
    p.settings.quality = 'thap';
    p.settings.wheel = true;
    p.settings.hands = { x: 0.25, y: 1 };
    p.settings.tet = 'on';
    p.settings.take = true;
    expect(saveProfile(store, p)).toBe(true);
    expect(loadProfile(store)).toEqual(p);
  });

  it('starts over from damaged data', () => {
    for (const bad of ['{', 'null', '[]', '"x"', '12']) expect(stored(bad)).toEqual({ ...fresh(), rider: expect.stringMatching(/^[a-z0-9]{24}$/) });
  });

  it('repairs what it can', () => {
    for (const coins of [-5, 1e999, '9', null, 2.5]) expect(stored({ coins }).coins, String(coins)).toBe(500);
    const p = stored({
      name: 'x'.repeat(50), coins: 77, look: [99, 1, 0, 0, 0, 'a', 1], owned: { car: [0, 3, 99, 3, 'x'], paint: 'all', who: [0] },
      best: { 'nguyen-hue': 61000, bad: 'x', 'pho-co': -1 }, settings: { quality: 'ultra', sound: 7, fps: 'yes', wheel: 1, hands: { x: 9, y: 'up' }, tet: 'maybe', rivals: 'zz', take: 'ja', jobs: 'zz' },
    });
    expect(p.name).toBe('');
    expect(p.coins).toBe(77);
    expect(p.owned.car).toEqual([0, 3]);
    expect(p.owned.paint).toEqual([0]);
    expect(p.look).toEqual([0, 0, 0, 0, 0, 0, 1]); // paint 1 was never owned
    expect(p.best).toEqual({ 'nguyen-hue': 61000 });
    expect(p.settings).toEqual({ quality: 'auto', sound: 1, fps: false, wheel: false, hands: { x: 1, y: 0 }, tet: 'auto', rivals: 'suc', take: false, jobs: 'all', self: true, view: 0 });
  });

  it('keeps the day, the streak and the number of the rider', () => {
    const daily = { day: 20_000, done: [1, 7.5, 0], streak: 3, last: 20_000 };
    const rider = 'a1'.repeat(12);
    expect(stored({ daily, races: 5, seen: 20_000, rider })).toMatchObject({ daily, races: 5, seen: 20_000, rider });
    const odd = stored({ daily: { day: 'x', done: [1, 'x', null, 4], streak: -3 }, races: 1.5, rider: 'x y' });
    expect(odd.daily).toEqual({ day: 0, done: [1, 0, 0], streak: 0, last: 0 });
    expect(odd.races).toBe(0);
    expect(odd.rider).toMatch(/^[a-z0-9]{24}$/);
    expect(fresh().rider).not.toBe(fresh().rider);
  });

  it('keeps the times of the last days', () => {
    expect(stored({ days: { 20000: 61_000, x: 5, 19999: -1, 19998: 'a' } }).days).toEqual({ 20000: 61_000 });
  });

  it('keeps the form and against whom one likes to race', () => {
    expect(fresh().form).toBe(FORM.start);
    expect(skillOf(fresh())).toBeNull();
    const p = stored({ form: 0.42, races: 9, settings: { rivals: 'kho' } });
    expect(p.form).toBe(0.42);
    expect(skillOf(p)).toBe(SKILLS.find((s) => s.id === 'kho')!.skill);
    for (const form of ['x', null, 99, -99, Number.NaN]) expect(stored({ form }).form, String(form)).toBe(FORM.start);
    // Whoever has raced before there was such a thing is no beginner.
    expect(stored({ races: 12 }).form).toBeGreaterThan(FORM.start);
  });

  it('plays on without storage', () => {
    const broken = {
      getItem: (): string => { throw new Error('blocked'); },
      setItem: (): void => { throw new Error('blocked'); },
    };
    const p = loadProfile(broken);
    expect(p).toEqual({ ...fresh(), rider: expect.any(String) });
    expect(saveProfile(broken, p)).toBe(false);
    expect(loadProfile(null)).toEqual({ ...fresh(), rider: expect.any(String) });
  });
});

describe('a medal', () => {
  it('pays its bonus on top of the race, once', () => {
    const p = loadProfile(null);
    const before = p.coins;
    const [, silver] = goalsOf('ho-guom');
    expect(award(p, 'ho-guom', 100, silver)).toEqual({ record: true, medal: 2, bonus: 300 });
    expect(p.coins).toBe(before + 400);
    expect(award(p, 'ho-guom', 100, silver - 5)).toEqual({ record: true, medal: 0, bonus: 0 });
    expect(award(p, 'ho-guom', 100, null)).toEqual({ record: false, medal: 0, bonus: 0 });
  });
});
