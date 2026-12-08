import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { MiddlewareHandler } from 'hono';
import type { Env } from './env';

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
export function accessGuard(options: { jwks?: JwksFor } = {}): MiddlewareHandler<{ Bindings: Env }> {
  const jwksFor = options.jwks ?? remoteJwks;
  return async (c, next) => {
    const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: aud, DEV_BYPASS_ACCESS: bypass } = c.env;
    if (!team || !aud) {
      if (bypass === '1') return next();
      return c.json(unauthorized, 401);
    }
    const token = c.req.header('Cf-Access-Jwt-Assertion');
    if (!token) return c.json(unauthorized, 401);
    try {
      await jwtVerify(token, jwksFor(team), { issuer: team, audience: aud });
    } catch {
      return c.json(unauthorized, 401); // never log the token
    }
    return next();
  };
}
