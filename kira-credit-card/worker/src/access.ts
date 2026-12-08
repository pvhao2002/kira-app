import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import type { MiddlewareHandler } from 'hono';
import type { WorkerEnv } from './env';

type JwksFor = (teamDomain: string) => JWTVerifyGetKey;

const remoteSets = new Map<string, JWTVerifyGetKey>();
const remoteJwks: JwksFor = (team) => {
  let set = remoteSets.get(team);
  if (!set) {
    set = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`));
    remoteSets.set(team, set);
  }
  return set;
};

const unauthorized = { message: 'Chưa đăng nhập' };

/**
 * Re-checks the Cloudflare Access JWT on every API call, so a misconfigured Access app never exposes data.
 * Fails closed: with Access unconfigured only the explicit local-dev bypass gets through.
 */
export function accessGuard(options: { jwks?: JwksFor } = {}): MiddlewareHandler<WorkerEnv> {
  const jwksFor = options.jwks ?? remoteJwks;
  return async (c, next) => {
    const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: aud, DEV_BYPASS_ACCESS: bypass } = c.env;
    if (!team || !aud) {
      if (team || aud || bypass !== '1') return c.json(unauthorized, 401);
      c.set('ownerId', 'dev:local');
      return next();
    }
    const token = c.req.header('Cf-Access-Jwt-Assertion');
    if (!token) return c.json(unauthorized, 401);
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, jwksFor(team), {
        issuer: team, audience: aud, requiredClaims: ['exp', 'sub'],
      }));
    } catch {
      return c.json(unauthorized, 401); // never log the token
    }
    const { sub, email } = payload;
    if (typeof sub !== 'string' || !sub.trim() || typeof email !== 'string' || !email.trim()) {
      return c.json(unauthorized, 401);
    }

    const ownerId = `access:${sub}`;
    c.set('ownerId', ownerId);
    const legacyOwner = c.env.LEGACY_OWNER_EMAIL?.trim().toLowerCase();
    if (legacyOwner && email.trim().toLowerCase() === legacyOwner) {
      await c.env.DB.prepare('UPDATE cards SET owner_id = ? WHERE owner_id IS NULL').bind(ownerId).run();
    }
    return next();
  };
}
