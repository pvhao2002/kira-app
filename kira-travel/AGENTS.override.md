# kira-travel — module rules

Scope: `kira-travel/` only. A shared trip planner for a small group, in Vietnamese, with **no login**: anyone with the
URL can read and edit. Two views per trip: **Kế hoạch** (plan items: transport, stay, food, play, ticket, other — by
day/time, with cost and done flag) and **Tham khảo** (a group-chat board of links, notes and photos that can be turned
into plan items). Every change is pushed live to every open tab.
Live at `https://travel.kira.id.vn` (Worker custom domain; `workers.dev` also on).
Deploys from `.github/workflows/deploy-kira-travel.yml` on push to `master`. API contract: `docs/api.md`.

- `worker/` — one Cloudflare Worker: Hono on `/api/*`, D1 (`DB`), one Durable Object per trip (`ROOM`, class
  `TripRoom`) holding hibernating WebSockets, and Workers Static Assets serving `worker/public` (plain HTML/CSS/JS,
  no build step).
- Writes go to D1 first; the Worker then calls `TripRoom.broadcast` with `{type, data}`. The DO stores nothing.
  Clients reload the whole trip after a reconnect, so a missed event is never lost data.

## Rules
- No auth by design. Trip ids are 16 random chars and are the only access control; never expose a way to enumerate
  them beyond `GET /api/trips` (the home list), and never make ids sequential.
- Money is whole VND in an `INTEGER` column; never floats.
- Links must be `http(s)` (validated server-side in `src/validate.ts`); the UI only ever inserts user text as text
  nodes (`h()` in `public/app.js`), never `innerHTML`.
- Chat links are found by `public/links.js` (`findLinks`, unit-tested in `test/links.test.ts`): http(s), `www.` and
  bare domains on a known TLD, all opened in a new tab with `rel="noopener noreferrer"`.
- Photos are shrunk in the browser (≤1600px JPEG) and stored as D1 BLOBs, capped at 1.5 MB (D1 row limit is 2 MB).
- SQL uses bound parameters only. Schema changes are new files in `worker/migrations/`; never edit an applied one.
- Change the API and `docs/api.md` together.

## Verify (Windows)
- Worker: `cd kira-travel/worker && npx vitest run && npx tsc --noEmit -p .`
- Runtime: `npx wrangler d1 migrations apply kira-travel --local`, then `npx wrangler dev` in `worker/`
  (launch config `kira-travel`, port 8788).
