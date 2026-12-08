import { Hono } from 'hono';
import { allowedMonths, cardCycles, todayInVietnam, type CardCycles } from './cycles';
import { BadRequest, isCycleMonth, parseCardInput } from './validate';
import type { WorkerEnv } from './env';

interface CardRow {
  id: number;
  bank: string;
  last4: string;
  statement_day: number;
  due_day: number;
  created_at: string;
}

export interface CardDto extends CardCycles {
  id: number;
  bank: string;
  last4: string;
  statementDay: number;
  dueDay: number;
}

const COLUMNS = 'id, bank, last4, statement_day, due_day, created_at';

function schedule(row: CardRow) {
  return { statementDay: row.statement_day, dueDay: row.due_day, createdAt: row.created_at };
}

function toDto(row: CardRow, paid: Set<string>, today: string): CardDto {
  return {
    id: row.id, bank: row.bank, last4: row.last4, statementDay: row.statement_day, dueDay: row.due_day,
    ...cardCycles(schedule(row), paid, today),
  };
}

/** overdue → waiting (soonest due) → paid (soonest next statement). */
function rank(c: CardDto): [number, string] {
  if (c.overdue.length || c.current.state === 'OVERDUE') return [0, c.overdue[0]?.dueDate ?? c.current.dueDate];
  if (c.current.state === 'WAITING') return [1, c.current.dueDate];
  return [2, c.nextStatementDate];
}

function compare(a: CardDto, b: CardDto): number {
  const [ra, ka] = rank(a);
  const [rb, kb] = rank(b);
  return ra - rb || ka.localeCompare(kb) || a.id - b.id;
}

async function paidMonths(db: D1Database, cardId: number, ownerId: string): Promise<Set<string>> {
  const { results } = await db.prepare(
    'SELECT cycle_month FROM payments JOIN cards ON cards.id = payments.card_id WHERE cards.id = ? AND owner_id = ?',
  ).bind(cardId, ownerId).all<{ cycle_month: string }>();
  return new Set(results.map((r) => r.cycle_month));
}

async function findCard(db: D1Database, rawId: string, ownerId: string): Promise<CardRow | null> {
  if (!/^\d{1,15}$/.test(rawId)) return null;
  return db.prepare(`SELECT ${COLUMNS} FROM cards WHERE id = ? AND owner_id = ?`)
    .bind(Number(rawId), ownerId).first<CardRow>();
}

async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new BadRequest('Dữ liệu không hợp lệ');
  }
}

const notFound = { message: 'Không tìm thấy thẻ' };

export const cards = new Hono<WorkerEnv>();

cards.get('/', async (c) => {
  const today = todayInVietnam(new Date());
  const ownerId = c.get('ownerId');
  const [{ results: rows }, { results: payments }] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT ${COLUMNS} FROM cards WHERE owner_id = ?`).bind(ownerId),
    c.env.DB.prepare(
      'SELECT card_id, cycle_month FROM payments JOIN cards ON cards.id = payments.card_id WHERE owner_id = ?',
    ).bind(ownerId),
  ]) as [D1Result<CardRow>, D1Result<{ card_id: number; cycle_month: string }>];
  const paidByCard = new Map<number, Set<string>>();
  for (const p of payments) {
    if (!paidByCard.has(p.card_id)) paidByCard.set(p.card_id, new Set());
    paidByCard.get(p.card_id)!.add(p.cycle_month);
  }
  return c.json(rows.map((r) => toDto(r, paidByCard.get(r.id) ?? new Set(), today)).sort(compare));
});

cards.post('/', async (c) => {
  const input = parseCardInput(await readJson(c.req.raw));
  const row = await c.env.DB.prepare(
    `INSERT INTO cards (owner_id, bank, last4, statement_day, due_day, created_at)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
  ).bind(c.get('ownerId'), input.bank, input.last4, input.statementDay, input.dueDay, new Date().toISOString()).first<CardRow>();
  return c.json(toDto(row!, new Set(), todayInVietnam(new Date())), 201);
});

cards.put('/:id', async (c) => {
  const ownerId = c.get('ownerId');
  const existing = await findCard(c.env.DB, c.req.param('id'), ownerId);
  if (!existing) return c.json(notFound, 404);
  const input = parseCardInput(await readJson(c.req.raw));
  const row = await c.env.DB.prepare(
    `UPDATE cards SET bank = ?, last4 = ?, statement_day = ?, due_day = ?
     WHERE id = ? AND owner_id = ? RETURNING ${COLUMNS}`,
  ).bind(input.bank, input.last4, input.statementDay, input.dueDay, existing.id, ownerId).first<CardRow>();
  if (!row) return c.json(notFound, 404);
  return c.json(toDto(row, await paidMonths(c.env.DB, row.id, ownerId), todayInVietnam(new Date())));
});

cards.delete('/:id', async (c) => {
  const ownerId = c.get('ownerId');
  const existing = await findCard(c.env.DB, c.req.param('id'), ownerId);
  if (!existing) return c.json(notFound, 404);
  await c.env.DB.prepare('DELETE FROM cards WHERE id = ? AND owner_id = ?').bind(existing.id, ownerId).run();
  return c.body(null, 204);
});

async function paymentTarget(db: D1Database, rawId: string, ownerId: string, month: string) {
  const card = await findCard(db, rawId, ownerId);
  if (!card) return null;
  if (!isCycleMonth(month) || !allowedMonths(schedule(card), todayInVietnam(new Date())).includes(month)) {
    throw new BadRequest('Kỳ sao kê không hợp lệ cho thẻ này');
  }
  return card;
}

cards.put('/:id/payments/:month', async (c) => {
  const ownerId = c.get('ownerId');
  const month = c.req.param('month');
  const card = await paymentTarget(c.env.DB, c.req.param('id'), ownerId, month);
  if (!card) return c.json(notFound, 404);
  await c.env.DB.prepare(
    'INSERT OR IGNORE INTO payments (card_id, cycle_month, paid_at) SELECT id, ?, ? FROM cards WHERE id = ? AND owner_id = ?',
  ).bind(month, new Date().toISOString(), card.id, ownerId).run();
  return c.body(null, 204);
});

cards.delete('/:id/payments/:month', async (c) => {
  const ownerId = c.get('ownerId');
  const month = c.req.param('month');
  const card = await paymentTarget(c.env.DB, c.req.param('id'), ownerId, month);
  if (!card) return c.json(notFound, 404);
  await c.env.DB.prepare(
    'DELETE FROM payments WHERE cycle_month = ? AND card_id IN (SELECT id FROM cards WHERE id = ? AND owner_id = ?)',
  ).bind(month, card.id, ownerId).run();
  return c.body(null, 204);
});
