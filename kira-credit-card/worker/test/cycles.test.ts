import { describe, expect, it } from 'vitest';
import { allowedMonths, cardCycles, cycleFor, todayInVietnam } from '../src/cycles';

describe('cycleFor', () => {
  it('puts the due date in the next month when the due day is before the statement day', () => {
    expect(cycleFor('2026-12', 25, 10)).toEqual({ cycleMonth: '2026-12', statementDate: '2026-12-25', dueDate: '2027-01-10' });
  });
  it('keeps the due date in the same month when the due day is after the statement day', () => {
    expect(cycleFor('2026-12', 5, 25).dueDate).toBe('2026-12-25');
  });
  it('clamps statement day 31 to the end of February', () => {
    expect(cycleFor('2027-02', 31, 15).statementDate).toBe('2027-02-28');
    expect(cycleFor('2028-02', 31, 15).statementDate).toBe('2028-02-29');
  });
  it('clamps due day 31 in a 30-day month', () => {
    expect(cycleFor('2026-03', 31, 31).dueDate).toBe('2026-04-30');
  });
  it('puts a due day equal to the statement day in the next month', () => {
    expect(cycleFor('2026-12', 15, 15).dueDate).toBe('2027-01-15');
  });
});

describe('todayInVietnam', () => {
  it('uses the Vietnamese calendar date, not UTC', () => {
    expect(todayInVietnam(new Date('2026-12-05T17:30:00Z'))).toBe('2026-12-06');
  });
});

describe('cardCycles', () => {
  const card = { statementDay: 5, dueDay: 25, createdAt: '2026-12-08T02:00:00Z' };

  it('counts an open bill issued before the card was added', () => {
    expect(cardCycles(card, new Set(), '2026-12-08').current)
      .toMatchObject({ cycleMonth: '2026-12', state: 'WAITING', daysLeft: 17 });
  });
  it('marks the current cycle paid and gives the next statement date', () => {
    const c = cardCycles(card, new Set(['2026-12']), '2026-12-08');
    expect(c.current.state).toBe('PAID');
    expect(c.nextStatementDate).toBe('2027-01-05');
  });
  it('shows an unpaid past-due previous cycle next to the new one', () => {
    const jan = cardCycles(card, new Set(), '2027-01-06');
    expect(jan.current.cycleMonth).toBe('2027-01');
    expect(jan.overdue.map((c) => c.cycleMonth)).toEqual(['2026-12']);
    expect(jan.overdue[0].state).toBe('OVERDUE');
  });
  it('marks the current cycle overdue the day after the due date', () => {
    expect(cardCycles(card, new Set(), '2026-12-26').current).toMatchObject({ state: 'OVERDUE', daysLeft: -1 });
  });
  it('keeps the due day itself as waiting with zero days left', () => {
    expect(cardCycles(card, new Set(), '2026-12-25').current).toMatchObject({ state: 'WAITING', daysLeft: 0 });
  });
  it('never looks back before the cycle current when the card was added', () => {
    const late = { statementDay: 20, dueDay: 5, createdAt: '2026-12-08T00:00:00Z' };
    expect(cardCycles(late, new Set(), '2026-12-08').overdue).toEqual([]);
  });
});

describe('cardCycles when the due day equals the statement day', () => {
  it('keeps the previous bill visible on its due date', () => {
    const same = { statementDay: 5, dueDay: 5, createdAt: '2026-11-10T00:00:00Z' };
    const c = cardCycles(same, new Set(), '2026-12-05');
    expect(c.current.cycleMonth).toBe('2026-12');
    expect(c.overdue.map((v) => [v.cycleMonth, v.state, v.daysLeft])).toEqual([['2026-11', 'WAITING', 0]]);
  });
});

describe('allowedMonths', () => {
  it('runs from the card creation cycle to the current cycle', () => {
    expect(allowedMonths({ statementDay: 5, dueDay: 25, createdAt: '2026-12-08T02:00:00Z' }, '2027-01-06'))
      .toEqual(['2026-12', '2027-01']);
  });
});
