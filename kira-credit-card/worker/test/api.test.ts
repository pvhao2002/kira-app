import { env, SELF } from 'cloudflare:test';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Card = {
  id: number; bank: string; last4: string; statementDay: number; dueDay: number;
  current: { cycleMonth: string; state: string; daysLeft: number; dueDate: string };
  overdue: { cycleMonth: string }[];
  nextStatementDate: string;
};

function api(path: string, init: RequestInit & { json?: unknown } = {}) {
  const { json, ...rest } = init;
  return SELF.fetch(`https://cards.test${path}`, {
    ...rest,
    headers: json === undefined ? rest.headers : { 'content-type': 'application/json' },
    body: json === undefined ? rest.body : JSON.stringify(json),
  });
}

async function create(input: Record<string, unknown>): Promise<Card> {
  const res = await api('/api/cards', { method: 'POST', json: input });
  expect(res.status).toBe(201);
  return res.json();
}

async function list(): Promise<Card[]> {
  const res = await api('/api/cards');
  expect(res.status).toBe(200);
  return res.json();
}

const vcb = { bank: 'Vietcombank', last4: '1234', statementDay: 5, dueDay: 25 };

describe('bank catalog', () => {
  it('returns catalog data and resolves the selected code server-side', async () => {
    const response = await api('/api/banks');
    expect(response.status).toBe(200);
    expect(await response.json()).toContainEqual(expect.objectContaining({
      code: 'VCB', bin: '970436', shortName: 'Vietcombank', active: true,
    }));
    expect(await create({ ...vcb, bank: 'wrong', bankCode: 'VCB', cardName: '  Visa Platinum  ' }))
      .toMatchObject({ bank: 'Vietcombank', bankCode: 'VCB', cardName: 'Visa Platinum' });
  });

  it('preserves omitted fields, links a unique changed legacy name, and honors explicit null', async () => {
    const card = await create({ ...vcb, bankCode: 'VCB', cardName: 'Visa' });
    const update = async (json: Record<string, unknown>) => {
      const res = await api(`/api/cards/${card.id}`, { method: 'PUT', json });
      expect(res.status).toBe(200);
      return res.json();
    };
    expect(await update(vcb)).toMatchObject({ bankCode: 'VCB', cardName: 'Visa' });
    expect(await update({ ...vcb, bank: 'Ngan hang TMCP Quan doi' })).toMatchObject({ bankCode: 'MB', cardName: 'Visa' });
    expect(await update({ ...vcb, bank: 'My bank' })).toMatchObject({ bankCode: null, cardName: 'Visa' });
    expect(await update({ ...vcb, bankCode: null, cardName: '   ' })).toMatchObject({ bankCode: null, cardName: null });
  });

  it('keeps an existing inactive bank while rejecting new associations and invalid values', async () => {
    const card = await create({ ...vcb, bankCode: 'VCB' });
    await env.DB.prepare("UPDATE banks SET active = 0 WHERE code = 'VCB'").run();
    try {
      const response = await api(`/api/cards/${card.id}`, { method: 'PUT', json: { ...vcb, bankCode: 'VCB' } });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ bankCode: 'VCB' });
      for (const fields of [{ bankCode: 'VCB' }, { bankCode: 'missing' }, { cardName: 'a'.repeat(81) }]) {
        expect((await api('/api/cards', { method: 'POST', json: { ...vcb, ...fields } })).status).toBe(400);
      }
    } finally {
      await env.DB.prepare("UPDATE banks SET active = 1 WHERE code = 'VCB'").run();
    }
  });
});

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T03:00:00Z')); // 08/12 10:00 in Vietnam
});
afterAll(() => vi.useRealTimers());
beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM payments'), env.DB.prepare('DELETE FROM cards')]);
});

describe('POST /api/cards', () => {
  it('trims the bank name and keeps a leading-zero last4 as a string', async () => {
    const card = await create({ bank: '  Vietcombank ', last4: '0123', statementDay: 5, dueDay: 25 });
    expect(card.bank).toBe('Vietcombank');
    expect(card.last4).toBe('0123');
    expect(card.current).toMatchObject({ cycleMonth: '2026-12', state: 'WAITING', daysLeft: 17 });
  });

  it('keeps Vietnamese diacritics in the bank name', async () => {
    expect((await create({ ...vcb, bank: 'Ngân hàng Á Châu' })).bank).toBe('Ngân hàng Á Châu');
  });

  it.each([
    ['3-digit last4', { ...vcb, last4: '123' }],
    ['non-digit last4', { ...vcb, last4: '12a4' }],
    ['numeric last4', { ...vcb, last4: 1234 }],
    ['statement day 0', { ...vcb, statementDay: 0 }],
    ['due day 32', { ...vcb, dueDay: 32 }],
    ['fractional day', { ...vcb, dueDay: 2.5 }],
    ['blank bank', { ...vcb, bank: '   ' }],
    ['bank over 60 chars', { ...vcb, bank: 'x'.repeat(61) }],
  ])('rejects %s with a message', async (_name, input) => {
    const res = await api('/api/cards', { method: 'POST', json: input });
    expect(res.status).toBe(400);
    expect((await res.json<{ message: string }>()).message).toBeTruthy();
  });

  it('rejects a body that is not JSON', async () => {
    const res = await api('/api/cards', { method: 'POST', body: 'nope', headers: { 'content-type': 'application/json' } });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/cards', () => {
  it('puts overdue first, then waiting by soonest due, then paid', async () => {
    const paid = await create({ ...vcb, bank: 'Paid' });
    await api(`/api/cards/${paid.id}/payments/2026-12`, { method: 'PUT' });
    await create({ ...vcb, bank: 'Late', statementDay: 20, dueDay: 5 }); // Nov cycle due 05/12 → overdue
    await create({ ...vcb, bank: 'Later', statementDay: 1, dueDay: 28 }); // due 28/12
    await create({ ...vcb, bank: 'Soon', statementDay: 1, dueDay: 15 }); // due 15/12
    expect((await list()).map((c) => c.bank)).toEqual(['Late', 'Soon', 'Later', 'Paid']);
  });
});

describe('payments', () => {
  it('marks paid idempotently and undoes', async () => {
    const card = await create(vcb);
    expect((await api(`/api/cards/${card.id}/payments/2026-12`, { method: 'PUT' })).status).toBe(204);
    expect((await api(`/api/cards/${card.id}/payments/2026-12`, { method: 'PUT' })).status).toBe(204);
    const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM payments').first<{ n: number }>();
    expect(rows?.n).toBe(1);
    expect((await list())[0].current.state).toBe('PAID');

    expect((await api(`/api/cards/${card.id}/payments/2026-12`, { method: 'DELETE' })).status).toBe(204);
    expect((await list())[0].current.state).toBe('WAITING');
  });

  it.each(['2027-01', '2026-10', '2026-13', 'abc'])('rejects month %s', async (month) => {
    const card = await create(vcb);
    expect((await api(`/api/cards/${card.id}/payments/${month}`, { method: 'PUT' })).status).toBe(400);
  });

  it('returns 404 for an unknown card', async () => {
    expect((await api('/api/cards/999/payments/2026-12', { method: 'PUT' })).status).toBe(404);
  });
});

describe('PUT and DELETE /api/cards/:id', () => {
  it('keeps the paid month when the statement day changes', async () => {
    const card = await create(vcb);
    await api(`/api/cards/${card.id}/payments/2026-12`, { method: 'PUT' });
    const res = await api(`/api/cards/${card.id}`, { method: 'PUT', json: { ...vcb, statementDay: 3 } });
    expect(res.status).toBe(200);
    expect((await res.json<Card>()).current).toMatchObject({ cycleMonth: '2026-12', state: 'PAID' });
  });

  it('deletes a card and its payments', async () => {
    const card = await create(vcb);
    await api(`/api/cards/${card.id}/payments/2026-12`, { method: 'PUT' });
    expect((await api(`/api/cards/${card.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(await list()).toEqual([]);
    const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM payments').first<{ n: number }>();
    expect(rows?.n).toBe(0);
  });

  it('returns 404 for unknown ids', async () => {
    expect((await api('/api/cards/999', { method: 'PUT', json: vcb })).status).toBe(404);
    expect((await api('/api/cards/999', { method: 'DELETE' })).status).toBe(404);
    expect((await api('/api/cards/abc', { method: 'DELETE' })).status).toBe(404);
  });
});
