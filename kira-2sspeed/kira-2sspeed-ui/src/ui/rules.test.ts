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
    openRules('race', false, picked);
    const all = [...document.querySelectorAll<HTMLButtonElement>('dialog .modes [role=radio]')];
    expect(all).toHaveLength(MODES.length);
    expect(all.map((b) => b.getAttribute('aria-checked'))).toEqual(MODES.map((m) => String(m.id === 'race')));
    MODES.forEach((m, i) => expect(all[i].textContent).toBe(m.name + m.note));
    all[1].click();
    expect(picked).toHaveBeenCalledWith('knock', false);
    expect(document.querySelector('dialog')).toBeNull();
  });

  it('goes with the weather, which stays when the way to play changes', () => {
    const picked = vi.fn();
    openRules('knock', false, picked);
    const sky = [...document.querySelectorAll<HTMLButtonElement>('dialog .choices [role=radio]')];
    expect(sky.map((b) => b.textContent)).toEqual(['Khô ráo', 'Trời mưa']);
    sky[1].click();
    expect(picked).toHaveBeenLastCalledWith('knock', true);
    expect(document.querySelector('dialog')).not.toBeNull();
    document.querySelectorAll<HTMLButtonElement>('dialog .modes [role=radio]')[0].click();
    expect(picked).toHaveBeenLastCalledWith('race', true);
  });

  it('is only what can be played together when friends are there', () => {
    document.querySelectorAll('dialog').forEach((d) => d.remove());
    openRules('race', false, vi.fn(), true);
    const all = [...document.querySelectorAll('dialog .modes [role=radio] b')].map((b) => b.textContent);
    expect(all).toEqual(['Đua thường', 'Loại trực tiếp', 'Đạo cụ']);
  });

  it('is told in a few words', () => {
    expect(rulesText('knock', false)).toBe('Loại trực tiếp');
    expect(rulesText('race', true)).toBe('Đua thường, mưa');
    expect(rulesText('drift', true)).toBe('Điểm drift');
  });
});
