import {daysLeft} from './trash.page';

describe('daysLeft', () => {
  const now = Date.parse('2026-12-08T10:00:00Z');

  it('counts down from 30 days', () => {
    expect(daysLeft('2026-12-08T09:00:00Z', now)).toBe(30);
    expect(daysLeft('2026-12-01T10:00:00Z', now)).toBe(23);
  });

  it('never goes below 0 when the purge is late', () => {
    expect(daysLeft('2026-10-01T10:00:00Z', now)).toBe(0);
  });
});
