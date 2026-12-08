import { Hono } from 'hono';
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { accessGuard } from '../src/access';
import type { Env } from '../src/env';

const TEAM = 'https://kira.cloudflareaccess.com';
const AUD = 'aud-123';
let token: (claims: { aud: string; iss: string }) => Promise<string>;
let app: Hono<{ Bindings: Env }>;

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  token = ({ aud, iss }) => new SignJWT({ email: 'owner@example.com' })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime('5m')
    .sign(privateKey);
  app = new Hono<{ Bindings: Env }>();
  app.use('/api/*', accessGuard({ jwks: () => createLocalJWKSet({ keys: [jwk] }) }));
  app.get('/api/ping', (c) => c.text('ok'));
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

  it('allows the dev bypass only when Access is not configured', async () => {
    expect((await call({ ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '', DEV_BYPASS_ACCESS: '1' })).status).toBe(200);
    expect((await call({ ...configured, DEV_BYPASS_ACCESS: '1' })).status).toBe(401);
  });

  it('fails closed when Access is not configured and no bypass is set', async () => {
    expect((await call({ ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' })).status).toBe(401);
  });
});
