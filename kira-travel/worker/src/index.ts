import { Hono, type Context } from 'hono';
import type { Env, WorkerEnv } from './env';
import { BadRequest, parseItem, parseMessage, parseTrip } from './validate';

export { TripRoom } from './room';

const MAX_IMAGE_BYTES = 1_500_000; // the UI shrinks photos well below this
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const ITEM_COLS = `id, kind, day, time, title, note, link, cost, done = 1 AS done, created_at AS createdAt`;
const MSG_COLS = `id, author, text, link, image_ids AS imageIds, created_at AS createdAt`;

/** D1 hands back image_ids as JSON text (or null for text-only messages). */
const toMessage = (row: Record<string, unknown>) => ({ ...row, imageIds: JSON.parse((row.imageIds as string | null) ?? '[]') as string[] });
const TRIP_COLS = `id, name, start_date AS startDate, end_date AS endDate, created_at AS createdAt`;

const now = () => new Date().toISOString();

/** 16 random base32 chars: the trip id is the only thing between a stranger and the trip, so it must not be guessable. */
function randomId(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => alphabet[b % 32]).join('');
}

/** Tells every open tab on this trip what changed. Fire-and-forget: the write is already in D1. */
function publish(c: Context<WorkerEnv>, tripId: string, event: { type: string; data: unknown }) {
  const room = c.env.ROOM.get(c.env.ROOM.idFromName(tripId));
  c.executionCtx.waitUntil(room.broadcast(JSON.stringify(event)).catch(() => undefined));
}

async function requireTrip(env: Env, tripId: string) {
  const trip = await env.DB.prepare(`SELECT ${TRIP_COLS} FROM trips WHERE id = ?`).bind(tripId).first();
  if (!trip) throw new NotFound();
  return trip;
}

class NotFound extends Error {}

const json = async (c: Context) => c.req.json().catch(() => { throw new BadRequest('JSON không hợp lệ'); });

const app = new Hono<WorkerEnv>();

app.use('/api/*', async (c, next) => {
  await next();
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
});

app.get('/api/trips', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${TRIP_COLS} FROM trips ORDER BY COALESCE(start_date, created_at) DESC`).all();
  return c.json(results);
});

app.post('/api/trips', async (c) => {
  const t = parseTrip(await json(c));
  const id = randomId();
  const createdAt = now();
  await c.env.DB.prepare('INSERT INTO trips (id, name, start_date, end_date, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, t.name, t.startDate, t.endDate, createdAt).run();
  return c.json({ id, ...t, createdAt }, 201);
});

app.get('/api/trips/:id', async (c) => {
  const tripId = c.req.param('id');
  const trip = await requireTrip(c.env, tripId);
  const [items, messages] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT ${ITEM_COLS} FROM plan_items WHERE trip_id = ? ORDER BY day IS NULL, day, time IS NULL, time, id`).bind(tripId),
    c.env.DB.prepare(`SELECT ${MSG_COLS} FROM messages WHERE trip_id = ? ORDER BY id`).bind(tripId),
  ]);
  return c.json({ trip, items: items.results, messages: (messages.results as Record<string, unknown>[]).map(toMessage) });
});

app.put('/api/trips/:id', async (c) => {
  const tripId = c.req.param('id');
  await requireTrip(c.env, tripId);
  const t = parseTrip(await json(c));
  await c.env.DB.prepare('UPDATE trips SET name = ?, start_date = ?, end_date = ? WHERE id = ?')
    .bind(t.name, t.startDate, t.endDate, tripId).run();
  const trip = await requireTrip(c.env, tripId);
  publish(c, tripId, { type: 'trip', data: trip });
  return c.json(trip);
});

app.delete('/api/trips/:id', async (c) => {
  const tripId = c.req.param('id');
  await requireTrip(c.env, tripId);
  const { results: photos } = await c.env.DB.prepare('SELECT id FROM images WHERE trip_id = ?').bind(tripId).all<{ id: string }>();
  // D1 enforces foreign keys, so the cascade removes items, messages and photo rows; R2 needs its own delete.
  await c.env.DB.prepare('DELETE FROM trips WHERE id = ?').bind(tripId).run();
  for (let i = 0; i < photos.length; i += 1000) await c.env.PHOTOS.delete(photos.slice(i, i + 1000).map((p) => p.id)); // R2 takes ≤1000 keys per call
  publish(c, tripId, { type: 'trip-deleted', data: { id: tripId } });
  return c.body(null, 204);
});

app.post('/api/trips/:id/items', async (c) => {
  const tripId = c.req.param('id');
  await requireTrip(c.env, tripId);
  const i = parseItem(await json(c));
  const item = await c.env.DB.prepare(
    `INSERT INTO plan_items (trip_id, kind, day, time, title, note, link, cost, done, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${ITEM_COLS}`,
  ).bind(tripId, i.kind, i.day, i.time, i.title, i.note, i.link, i.cost, i.done ? 1 : 0, now()).first();
  publish(c, tripId, { type: 'item', data: item });
  return c.json(item, 201);
});

app.put('/api/trips/:id/items/:itemId', async (c) => {
  const tripId = c.req.param('id');
  const i = parseItem(await json(c));
  const item = await c.env.DB.prepare(
    `UPDATE plan_items SET kind = ?, day = ?, time = ?, title = ?, note = ?, link = ?, cost = ?, done = ?
     WHERE id = ? AND trip_id = ? RETURNING ${ITEM_COLS}`,
  ).bind(i.kind, i.day, i.time, i.title, i.note, i.link, i.cost, i.done ? 1 : 0, Number(c.req.param('itemId')), tripId).first();
  if (!item) throw new NotFound();
  publish(c, tripId, { type: 'item', data: item });
  return c.json(item);
});

app.delete('/api/trips/:id/items/:itemId', async (c) => {
  const tripId = c.req.param('id');
  const id = Number(c.req.param('itemId'));
  const { meta } = await c.env.DB.prepare('DELETE FROM plan_items WHERE id = ? AND trip_id = ?').bind(id, tripId).run();
  if (!meta.changes) throw new NotFound();
  publish(c, tripId, { type: 'item-deleted', data: { id } });
  return c.body(null, 204);
});

app.post('/api/trips/:id/images', async (c) => {
  const tripId = c.req.param('id');
  await requireTrip(c.env, tripId);
  const mime = (c.req.header('Content-Type') ?? '').split(';')[0].trim();
  if (!IMAGE_TYPES.includes(mime)) throw new BadRequest('Chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF');
  const data = await c.req.arrayBuffer();
  if (data.byteLength === 0 || data.byteLength > MAX_IMAGE_BYTES) throw new BadRequest('Ảnh tối đa 1,5 MB');
  const id = randomId();
  await c.env.PHOTOS.put(id, data, { httpMetadata: { contentType: mime } });
  // An empty data blob means the bytes are in R2 (data is NOT NULL from the D1-only days).
  await c.env.DB.prepare("INSERT INTO images (id, trip_id, mime, data, created_at) VALUES (?, ?, ?, x'', ?)")
    .bind(id, tripId, mime, now()).run();
  return c.json({ id }, 201);
});

app.get('/api/images/:imageId', async (c) => {
  const id = c.req.param('imageId');
  const img = await c.env.DB.prepare('SELECT mime, data FROM images WHERE id = ?').bind(id).first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!img) throw new NotFound();
  let bytes: ArrayBuffer | ReadableStream;
  const legacy = new Uint8Array(img.data as ArrayBuffer);
  if (legacy.byteLength) {
    // Photo from before R2: move it over on first view, then drop the D1 copy.
    await c.env.PHOTOS.put(id, legacy, { httpMetadata: { contentType: img.mime } });
    await c.env.DB.prepare("UPDATE images SET data = x'' WHERE id = ?").bind(id).run();
    bytes = legacy.buffer as ArrayBuffer;
  } else {
    const obj = await c.env.PHOTOS.get(id);
    if (!obj) throw new NotFound();
    bytes = obj.body;
  }
  return c.body(bytes, 200, {
    'Content-Type': img.mime,
    // Ids are random and photos are never edited in place.
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
});

app.post('/api/trips/:id/messages', async (c) => {
  const tripId = c.req.param('id');
  await requireTrip(c.env, tripId);
  const m = parseMessage(await json(c));
  const ids = JSON.stringify(m.imageIds);
  if (m.imageIds.length) {
    const found = await c.env.DB.prepare('SELECT count(*) AS n FROM images WHERE trip_id = ? AND id IN (SELECT value FROM json_each(?))')
      .bind(tripId, ids).first<number>('n');
    if (found !== m.imageIds.length) throw new BadRequest('Ảnh không tồn tại');
  }
  const row = await c.env.DB.prepare(
    `INSERT INTO messages (trip_id, author, text, link, image_ids, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING ${MSG_COLS}`,
  ).bind(tripId, m.author, m.text, m.link, m.imageIds.length ? ids : null, now()).first();
  const message = toMessage(row!);
  publish(c, tripId, { type: 'message', data: message });
  return c.json(message, 201);
});

app.delete('/api/trips/:id/messages/:messageId', async (c) => {
  const tripId = c.req.param('id');
  const id = Number(c.req.param('messageId'));
  const msg = await c.env.DB.prepare('DELETE FROM messages WHERE id = ? AND trip_id = ? RETURNING image_ids AS imageIds')
    .bind(id, tripId).first<{ imageIds: string | null }>();
  if (!msg) throw new NotFound();
  if (msg.imageIds) {
    const { results } = await c.env.DB.prepare('DELETE FROM images WHERE trip_id = ? AND id IN (SELECT value FROM json_each(?)) RETURNING id')
      .bind(tripId, msg.imageIds).all<{ id: string }>();
    if (results.length) await c.env.PHOTOS.delete(results.map((r) => r.id));
  }
  publish(c, tripId, { type: 'message-deleted', data: { id } });
  return c.body(null, 204);
});

app.get('/api/trips/:id/ws', async (c) => {
  if (c.req.header('Upgrade') !== 'websocket') return c.json({ message: 'Cần kết nối WebSocket' }, 426);
  const tripId = c.req.param('id');
  await requireTrip(c.env, tripId);
  return c.env.ROOM.get(c.env.ROOM.idFromName(tripId)).fetch(c.req.raw);
});

app.all('/api/*', (c) => c.json({ message: 'Không tìm thấy' }, 404));

app.onError((err, c) => {
  if (err instanceof BadRequest) return c.json({ message: err.message }, 400);
  if (err instanceof NotFound) return c.json({ message: 'Không tìm thấy' }, 404);
  console.error('unhandled error', err.name); // never log bodies
  return c.json({ message: 'Lỗi máy chủ, thử lại sau' }, 500);
});

export default app;
