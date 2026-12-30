// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { runId } from '../net/api';
import { challengePage, runLink, seconds, verdict } from './challenge';

describe('a challenge in words', () => {
  it('tells who was faster', () => {
    const rival = { name: 'Hào', ms: 65_123 };
    expect(verdict(64_000, rival)).toBe('Nhanh hơn Hào 1,123 giây');
    expect(verdict(66_123, rival)).toBe('Chậm hơn Hào 1,000 giây');
    expect(verdict(65_123, rival)).toMatch(/^Hòa/);
    expect(verdict(null, rival)).toMatch(/Chưa về đích/);
    expect(seconds(50)).toBe('0,050 giây');
  });

  it('has a link that leads back to the run', () => {
    expect(runId(runLink('ABCD2345'))).toBe('ABCD2345');
    expect(runId('#/thach-dau/abcd2345')).toBe('ABCD2345');
    expect(runId('#/phong/ABCDE')).toBeNull();
  });

  it('shows a name as text', () => {
    const { el } = challengePage({ map: 0, laps: 2, ms: 65_123, name: '<img src=x>', look: [5, 0, 0, 0, 0, 0, 1], road: 1, path: '' }, () => {}, () => {});
    expect(el.querySelector('h2')!.textContent).toBe('<img src=x> thách bạn');
    expect(el.textContent).toContain('1:05.123');
  });
});
