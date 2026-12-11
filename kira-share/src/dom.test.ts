import { describe, expect, it, vi } from 'vitest';
import { h } from './dom';

describe('h', () => {
  it('renders text as text, never as markup', () => {
    const el = h('p', {}, '<img src=x onerror=alert(1)>');
    expect(el.children).toHaveLength(0);
    expect(el.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('sets attributes, classes and listeners, skipping false/undefined', () => {
    const onClick = vi.fn();
    const el = h('button', { class: 'btn', type: 'button', disabled: false, 'aria-pressed': 'true', onClick });
    expect(el.className).toBe('btn');
    expect(el.hasAttribute('disabled')).toBe(false);
    expect(el.getAttribute('aria-pressed')).toBe('true');
    el.click();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('flattens children and drops empty ones', () => {
    const el = h('ul', {}, [h('li', {}, 'a'), null, false], h('li', {}, 2));
    expect([...el.children].map((c) => c.textContent)).toEqual(['a', '2']);
  });
});
