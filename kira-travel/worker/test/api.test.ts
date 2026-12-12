import { env, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

function api(path: string, init: RequestInit & { json?: unknown } = {}) {
  const { json, ...rest } = init;
  return SELF.fetch(`https://travel.test${path}`, {
    ...rest,
    headers: json === undefined ? rest.headers : { 'content-type': 'application/json' },
    body: json === undefined ? rest.body : JSON.stringify(json),
  });
}

async function newTrip(name = 'Đà Lạt') {
  const res = await api('/api/trips', { method: 'POST', json: { name, startDate: '2027-01-02', endDate: '2027-01-05' } });
  expect(res.status).toBe(201);
  return res.json<{ id: string }>();
}

describe('trips', () => {
  it('creates, lists and loads a trip with an unguessable id', async () => {
    const { id } = await newTrip();
    expect(id).toMatch(/^[a-z2-9]{16}$/);
    const list = await (await api('/api/trips')).json<{ id: string }[]>();
    expect(list.map((t) => t.id)).toContain(id);
    const full = await (await api(`/api/trips/${id}`)).json<{ trip: { name: string }; items: unknown[]; messages: unknown[] }>();
    expect(full).toMatchObject({ trip: { name: 'Đà Lạt' }, items: [], messages: [] });
  });

  it('rejects a blank name and a return before departure', async () => {
    expect((await api('/api/trips', { method: 'POST', json: { name: '  ' } })).status).toBe(400);
    const res = await api('/api/trips', { method: 'POST', json: { name: 'x', startDate: '2027-01-05', endDate: '2027-01-01' } });
    expect(res.status).toBe(400);
    expect((await res.json<{ message: string }>()).message).toContain('Ngày về');
  });

  it('answers 404 for an unknown trip', async () => {
    expect((await api('/api/trips/nope')).status).toBe(404);
  });
});

describe('plan items', () => {
  it('adds, updates, orders by day/time and deletes', async () => {
    const { id } = await newTrip();
    const base = { kind: 'food', title: 'Bánh căn', day: '2027-01-03', time: '19:00', cost: 120000 };
    const a = await (await api(`/api/trips/${id}/items`, { method: 'POST', json: base })).json<{ id: number }>();
    await api(`/api/trips/${id}/items`, { method: 'POST', json: { kind: 'transport', title: 'Xe giường nằm', day: '2027-01-02', time: '22:00' } });

    const upd = await api(`/api/trips/${id}/items/${a.id}`, { method: 'PUT', json: { ...base, done: true } });
    expect(await upd.json()).toMatchObject({ id: a.id, done: 1, cost: 120000 });

    const { items } = await (await api(`/api/trips/${id}`)).json<{ items: { title: string }[] }>();
    expect(items.map((i) => i.title)).toEqual(['Xe giường nằm', 'Bánh căn']);

    expect((await api(`/api/trips/${id}/items/${a.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await api(`/api/trips/${id}/items/${a.id}`, { method: 'DELETE' })).status).toBe(404);
  });

  it('rejects bad kinds, fractional money and javascript: links', async () => {
    const { id } = await newTrip();
    const bad = [
      { kind: 'spa', title: 'x' },
      { kind: 'food', title: 'x', cost: 10.5 },
      { kind: 'food', title: 'x', link: 'javascript:alert(1)' },
      { kind: 'food', title: 'x', time: '25:00' },
    ];
    for (const json of bad) expect((await api(`/api/trips/${id}/items`, { method: 'POST', json })).status).toBe(400);
  });

  it('cannot touch an item through another trip', async () => {
    const t1 = await newTrip();
    const t2 = await newTrip();
    const item = await (await api(`/api/trips/${t1.id}/items`, { method: 'POST', json: { kind: 'play', title: 'Hồ Tuyền Lâm' } })).json<{ id: number }>();
    expect((await api(`/api/trips/${t2.id}/items/${item.id}`, { method: 'DELETE' })).status).toBe(404);
  });
});

describe('board', () => {
  it('posts a message with several photos, text and link, serves them, and deletes all', async () => {
    const { id } = await newTrip();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const up = await api(`/api/trips/${id}/images`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png });
    expect(up.status).toBe(201);
    const { id: a } = await up.json<{ id: string }>();
    const { id: b } = await (await api(`/api/trips/${id}/images`, {
      method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: new Uint8Array([1]),
    })).json<{ id: string }>();

    const msg = await (await api(`/api/trips/${id}/messages`, {
      method: 'POST', json: { author: 'Kira', text: 'Quán này ngon', link: 'https://maps.app.goo.gl/abc', imageIds: [a, b] },
    })).json<{ id: number; imageIds: string[]; link: string }>();
    expect(msg).toMatchObject({ imageIds: [a, b], link: 'https://maps.app.goo.gl/abc' });

    const full = await (await api(`/api/trips/${id}`)).json<{ messages: { imageIds: string[] }[] }>();
    expect(full.messages[0].imageIds).toEqual([a, b]);

    const img = await api(`/api/images/${a}`);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(png);

    expect((await api(`/api/trips/${id}/messages/${msg.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await api(`/api/images/${a}`)).status).toBe(404);
    expect((await api(`/api/images/${b}`)).status).toBe(404);
  });

  it('gives a text-only message an empty photo list', async () => {
    const { id } = await newTrip();
    const msg = await (await api(`/api/trips/${id}/messages`, { method: 'POST', json: { author: 'Kira', text: 'Hi' } }))
      .json<{ imageIds: string[] }>();
    expect(msg.imageIds).toEqual([]);
  });

  it('rejects empty messages, non-images, another trip\'s photo, duplicates and too many photos', async () => {
    const t1 = await newTrip();
    const t2 = await newTrip();
    const post = (imageIds: unknown) => api(`/api/trips/${t1.id}/messages`, { method: 'POST', json: { author: 'Kira', imageIds } });
    expect((await api(`/api/trips/${t1.id}/messages`, { method: 'POST', json: { author: 'Kira' } })).status).toBe(400);
    expect((await post([])).status).toBe(400);
    expect((await api(`/api/trips/${t1.id}/images`, { method: 'POST', headers: { 'content-type': 'text/html' }, body: '<b>' })).status).toBe(400);
    const upload = async (tripId: string) => (await (await api(`/api/trips/${tripId}/images`, {
      method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: new Uint8Array([1]),
    })).json<{ id: string }>()).id;
    const mine = await upload(t1.id);
    expect((await post([mine, await upload(t2.id)])).status).toBe(400);
    expect((await post([mine, mine])).status).toBe(400);
    expect((await post(Array.from({ length: 11 }, () => mine))).status).toBe(400);
    expect((await post('nope')).status).toBe(400);
  });
});

describe('photo storage (R2)', () => {
  const upload = async (tripId: string, body = new Uint8Array([7, 8, 9])) =>
    (await (await api(`/api/trips/${tripId}/images`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body })).json<{ id: string }>()).id;
  const d1Bytes = (id: string) => env.DB.prepare('SELECT length(data) AS n FROM images WHERE id = ?').bind(id).first<number>('n');

  it('stores new photo bytes in R2, not in D1', async () => {
    const { id } = await newTrip();
    const imageId = await upload(id);
    const obj = await env.PHOTOS.get(imageId);
    expect(new Uint8Array(await obj!.arrayBuffer())).toEqual(new Uint8Array([7, 8, 9]));
    expect(obj!.httpMetadata?.contentType).toBe('image/jpeg');
    expect(await d1Bytes(imageId)).toBe(0);
    const img = await api(`/api/images/${imageId}`);
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(new Uint8Array([7, 8, 9]));
  });

  it('serves a photo still in D1 and moves it to R2', async () => {
    const { id } = await newTrip();
    await env.DB.prepare('INSERT INTO images (id, trip_id, mime, data, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind('legacyphoto00001', id, 'image/png', new Uint8Array([1, 2, 3]), 'n').run();
    const img = await api('/api/images/legacyphoto00001');
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(new Uint8Array(await (await env.PHOTOS.get('legacyphoto00001'))!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(await d1Bytes('legacyphoto00001')).toBe(0);
    expect(new Uint8Array(await (await api('/api/images/legacyphoto00001')).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('removes R2 objects when their message or trip is deleted', async () => {
    const { id } = await newTrip();
    const a = await upload(id);
    const b = await upload(id);
    const msg = await (await api(`/api/trips/${id}/messages`, { method: 'POST', json: { author: 'Kira', imageIds: [a] } })).json<{ id: number }>();
    await api(`/api/trips/${id}/messages/${msg.id}`, { method: 'DELETE' });
    expect(await env.PHOTOS.head(a)).toBeNull();
    expect(await env.PHOTOS.head(b)).not.toBeNull();
    expect((await api(`/api/trips/${id}`, { method: 'DELETE' })).status).toBe(204);
    expect(await env.PHOTOS.head(b)).toBeNull();
  });
});

describe('realtime', () => {
  it('pushes a new message to an open WebSocket on the same trip', async () => {
    const { id } = await newTrip();
    const res = await api(`/api/trips/${id}/ws`, { headers: { Upgrade: 'websocket' } });
    expect(res.status).toBe(101);
    const ws = res.webSocket!;
    ws.accept();
    const received = new Promise<{ type: string; data: { text: string } }>((resolve) => {
      ws.addEventListener('message', (e) => resolve(JSON.parse(e.data as string)));
    });
    await api(`/api/trips/${id}/messages`, { method: 'POST', json: { author: 'Kira', text: 'Đi thôi' } });
    expect(await received).toMatchObject({ type: 'message', data: { text: 'Đi thôi' } });
    ws.close();
  });

  it('refuses a socket for an unknown trip', async () => {
    expect((await api('/api/trips/nope/ws', { headers: { Upgrade: 'websocket' } })).status).toBe(404);
  });
});
