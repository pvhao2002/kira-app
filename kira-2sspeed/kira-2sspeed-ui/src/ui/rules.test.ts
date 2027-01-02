// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MODES } from '../sim/modes';
import { openRules, rulesText } from './rules';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = () => {}; // jsdom has neither
  HTMLDialogElement.prototype.close = function close() {
    this.dispatchEvent(new Event('close'));
  };
  document.body.innerHTML = '<div id="screen"></div>';
});

describe('the way to play', () => {
  it('is picked from a list that says what each is about', () => {
    const picked = vi.fn();
    openRules({ mode: 'race', rain: false, cup: 1 }, picked);
    const all = [...document.querySelectorAll<HTMLButtonElement>('dialog .modes [role=radio]')];
    expect(all).toHaveLength(MODES.length);
    expect(all.map((b) => b.getAttribute('aria-checked'))).toEqual(MODES.map((m) => String(m.id === 'race')));
    MODES.forEach((m, i) => expect(all[i].textContent).toBe(m.name + m.note));
    all[1].click();
    expect(picked).toHaveBeenCalledWith({ mode: 'knock', rain: false, cup: 1 });
    expect(document.querySelector('dialog')).toBeNull();
  });

  it('goes with the weather, which stays when the way to play changes', () => {
    const picked = vi.fn();
    openRules({ mode: 'knock', rain: false, cup: 3 }, picked);
    const sky = [...document.querySelectorAll<HTMLButtonElement>('dialog [aria-label=Trời] [role=radio]')];
    expect(sky.map((b) => b.textContent)).toEqual(['Khô ráo', 'Trời mưa']);
    sky[1].click();
    expect(picked).toHaveBeenLastCalledWith({ mode: 'knock', rain: true, cup: 3 });
    expect(document.querySelector('dialog')).not.toBeNull();
    document.querySelectorAll<HTMLButtonElement>('dialog .modes [role=radio]')[0].click();
    expect(picked).toHaveBeenLastCalledWith({ mode: 'race', rain: true, cup: 3 });
  });

  it('is a single race or a cup', () => {
    document.querySelectorAll('dialog').forEach((d) => d.remove());
    const picked = vi.fn();
    openRules({ mode: 'race', rain: false, cup: 3 }, picked);
    const legs = [...document.querySelectorAll<HTMLButtonElement>('dialog [aria-label="Giải đấu"] [role=radio]')];
    expect(legs.map((b) => [b.textContent, b.getAttribute('aria-checked')])).toEqual([['Một trận', 'false'], ['3 chặng', 'true'], ['4 chặng', 'false'], ['5 chặng', 'false']]);
    legs[3].click();
    expect(picked).toHaveBeenLastCalledWith({ mode: 'race', rain: false, cup: 5 });
  });

  it('is only what can be played together when friends are there', () => {
    document.querySelectorAll('dialog').forEach((d) => d.remove());
    openRules({ mode: 'race', rain: false, cup: 1 }, vi.fn(), true);
    const all = [...document.querySelectorAll('dialog .modes [role=radio] b')].map((b) => b.textContent);
    expect(all).toEqual(['Đua thường', 'Loại trực tiếp', 'Đạo cụ', 'Đua đội', 'Rượt bắt']);
  });

  it('is told in a few words', () => {
    expect(rulesText({ mode: 'knock', rain: false, cup: 1 })).toBe('Loại trực tiếp');
    expect(rulesText({ mode: 'race', rain: true, cup: 4 })).toBe('Đua thường, mưa, giải 4 chặng');
    expect(rulesText({ mode: 'drift', rain: true, cup: 4 })).toBe('Điểm drift');
  });
});
