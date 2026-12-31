// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { loadProfile } from '../shop/profile';
import type { App } from './app';
import { homePage } from './menu';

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
