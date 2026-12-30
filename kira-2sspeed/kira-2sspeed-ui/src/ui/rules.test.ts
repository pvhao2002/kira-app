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
    openRules('race', picked);
    const all = [...document.querySelectorAll<HTMLButtonElement>('dialog [role=radio]')];
    expect(all).toHaveLength(MODES.length);
    expect(all.map((b) => b.getAttribute('aria-checked'))).toEqual(MODES.map((m) => String(m.id === 'race')));
    MODES.forEach((m, i) => expect(all[i].textContent).toBe(m.name + m.note));
    all[1].click();
    expect(picked).toHaveBeenCalledWith('knock');
    expect(document.querySelector('dialog')).toBeNull();
  });

  it('is told in a few words', () => {
    expect(rulesText('knock')).toBe('Loại trực tiếp');
  });
});
