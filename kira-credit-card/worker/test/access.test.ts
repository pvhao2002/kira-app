import { env } from 'cloudflare:test';
import { Hono } from 'hono';
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from 'jose';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accessGuard } from '../src/access';
import { cards } from '../src/cards';
import type { Env, WorkerEnv } from '../src/env';

const TEAM = 'https://kira.cloudflareaccess.com';
const AUD = 'aud-123';
let token: (claims: { aud: string; iss: string; sub?: string; email?: string }) => Promise<string>;
let app: Hono<WorkerEnv>;

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  token = ({ aud, iss, sub = 'owner', email = 'owner@example.com' }) => new SignJWT({ sub, email })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime('5m')
    .sign(privateKey);
  app = new Hono<WorkerEnv>();
  app.use('/api/*', accessGuard({ jwks: () => createLocalJWKSet({ keys: [jwk] }) }));
  app.get('/api/ping', (c) => c.text('ok'));
  app.route('/api/cards', cards);
});

const configured = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD } as Env;

function call(env: Partial<Env>, headers: Record<string, string> = {}) {
  return app.request('/api/ping', { headers }, env as Env);
}

describe('accessGuard', () => {
  it('refuses a request without the Access header', async () => {
    const res = await call(configured);
    expect(res.status).toBe(401);
    expect((await res.json<{ message: string }>()).message).toBeTruthy();
  });

  it('refuses a token for another application', async () => {
    const res = await call(configured, { 'Cf-Access-Jwt-Assertion': await token({ aud: 'other', iss: TEAM }) });
    expect(res.status).toBe(401);
  });

  it('refuses a token from another team', async () => {
    const res = await call(configured, { 'Cf-Access-Jwt-Assertion': await token({ aud: AUD, iss: 'https://evil.cloudflareaccess.com' }) });
    expect(res.status).toBe(401);
  });

  it('refuses a garbage token', async () => {
    expect((await call(configured, { 'Cf-Access-Jwt-Assertion': 'abc.def.ghi' })).status).toBe(401);
  });

  it('accepts a valid token', async () => {
    const res = await call(configured, { 'Cf-Access-Jwt-Assertion': await token({ aud: AUD, iss: TEAM }) });
    expect(res.status).toBe(200);
  });

  it.each([{ sub: '' }, { email: '' }])('refuses a token with missing user identity (%j)', async (identity) => {
    const jwt = await token({ aud: AUD, iss: TEAM, ...identity });
    expect((await call(configured, { 'Cf-Access-Jwt-Assertion': jwt })).status).toBe(401);
  });

  it('allows the dev bypass only when Access is not configured', async () => {
    expect((await call({ ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '', DEV_BYPASS_ACCESS: '1' })).status).toBe(200);
    expect((await call({ ...configured, DEV_BYPASS_ACCESS: '1' })).status).toBe(401);
    expect((await call({ ...configured, ACCESS_TEAM_DOMAIN: '', DEV_BYPASS_ACCESS: '1' })).status).toBe(401);
    expect((await call({ ...configured, ACCESS_AUD: '', DEV_BYPASS_ACCESS: '1' })).status).toBe(401);
  });

  it('fails closed when Access is not configured and no bypass is set', async () => {
    expect((await call({ ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' })).status).toBe(401);
  });
});

const sample = { bank: 'VCB', last4: '1234', statementDay: 5, dueDay: 25 };

async function cardsAs(sub: string, email: string, legacyOwnerEmail?: string) {
  const jwt = await token({ aud: AUD, iss: TEAM, sub, email });
  const bindings = { ...configured, DB: env.DB, LEGACY_OWNER_EMAIL: legacyOwnerEmail };
  return (path = '', method = 'GET', body?: typeof sample) => app.request('/api/cards' + path, {
    method,
    headers: { 'Cf-Access-Jwt-Assertion': jwt, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  }, bindings);
}

describe('card ownership', () => {
  beforeEach(async () => {
    await env.DB.batch([env.DB.prepare('DELETE FROM payments'), env.DB.prepare('DELETE FROM cards')]);
  });

  it('isolates lists, edits, deletes and both payment actions by authenticated user', async () => {
    const owner = await cardsAs('owner', 'owner@example.com');
    const other = await cardsAs('other', 'other@example.com');
    const created = await owner('', 'POST', sample);
    expect(created.status).toBe(201);
    const card = await created.json<{ id: number; current: { cycleMonth: string } }>();
    expect((await other('', 'POST', { ...sample, bank: 'Other bank' })).status).toBe(201);
    const path = `/${card.id}`;
    const payment = `${path}/payments/${card.current.cycleMonth}`;

    expect(await (await other()).json()).toEqual([expect.objectContaining({ bank: 'Other bank' })]);
    expect((await other(path, 'PUT', sample)).status).toBe(404);
    expect((await other(path, 'DELETE')).status).toBe(404);
    expect((await other(payment, 'PUT')).status).toBe(404);
    expect((await owner(payment, 'PUT')).status).toBe(204);
    expect((await other(payment, 'DELETE')).status).toBe(404);

    const renamedOwner = await cardsAs('owner', 'new-owner@example.com');
    expect(await (await renamedOwner()).json()).toEqual([
      expect.objectContaining({ id: card.id, current: expect.objectContaining({ state: 'PAID' }) }),
    ]);
    expect((await owner(payment, 'DELETE')).status).toBe(204);
    expect((await owner(path, 'DELETE')).status).toBe(204);
  });

  it('keeps legacy cards private until the configured owner signs in and preserves their payments', async () => {
    const legacy = await env.DB.prepare(
      'INSERT INTO cards (bank, last4, statement_day, due_day, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
    ).bind(sample.bank, sample.last4, sample.statementDay, sample.dueDay, new Date().toISOString()).first<{ id: number }>();
    const id = legacy!.id;
    const month = '2026-12';
    await env.DB.prepare('INSERT INTO payments (card_id, cycle_month, paid_at) VALUES (?, ?, ?)')
      .bind(id, month, new Date().toISOString()).run();

    const unconfiguredOwner = await cardsAs('owner', 'owner@example.com');
    expect(await (await unconfiguredOwner()).json()).toEqual([]);
    const other = await cardsAs('other', 'other@example.com', 'owner@example.com');
    expect(await (await other()).json()).toEqual([]);
    expect((await other(`/${id}`, 'DELETE')).status).toBe(404);

    const owner = await cardsAs('owner', 'OWNER@example.com', 'owner@example.com');
    expect(await (await owner()).json()).toEqual([expect.objectContaining({ id })]);
    expect(await (await unconfiguredOwner()).json()).toEqual([expect.objectContaining({ id })]);
    expect(await env.DB.prepare('SELECT cycle_month FROM payments WHERE card_id = ?').bind(id).first())
      .toEqual({ cycle_month: month });
  });
});
