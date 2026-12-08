import { describe, expect, it } from 'vitest';
import { edge, kickoffIn, signedPct } from './format';

describe('edge and kick-off helpers (F2, F3)', () => {
  it('derives edge as prob × price − 1 and keeps a missing input a dash', () => {
    expect(edge(0.55, 1.9)).toBeCloseTo(0.045, 10);
    expect(edge(0.5, 1.8)).toBeCloseTo(-0.1, 10);
    expect(edge(null, 1.9)).toBeNull();
    expect(edge(0.5, null)).toBeNull();
  });

  it('signs percentages with a real minus sign', () => {
    expect(signedPct(0.045)).toBe('+4.5%');
    expect(signedPct(-0.119)).toBe('−11.9%');
    expect(signedPct(0)).toBe('0.0%');
    expect(signedPct(null)).toBe('—');
  });

  it('states kick-off relative to now', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    expect(kickoffIn('2026-12-08T12:45:00Z', now)).toBe('in 45m');
    expect(kickoffIn('2026-12-08T15:05:00Z', now)).toBe('in 3h 05m');
    expect(kickoffIn('2026-12-10T16:00:00Z', now)).toBe('in 2d 4h');
    expect(kickoffIn('2026-12-08T11:35:00Z', now)).toBe('started 25m ago');
    expect(kickoffIn(null, now)).toBe('—');
  });
});
