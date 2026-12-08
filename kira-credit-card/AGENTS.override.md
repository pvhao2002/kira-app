# kira-credit-card — module rules

Scope: `kira-credit-card/` only. A personal, mobile-first PWA that answers "have I paid this card's statement yet?".
Live at `https://card.kira.id.vn` (Worker custom domain behind Cloudflare Access; `workers.dev` off).
Deploys from `.github/workflows/deploy-kira-credit-card.yml` on push to `master`.
Design: `docs/superpowers/specs/2026-12-08-kira-credit-card-design.md`. API contract: `docs/api.md`.

- `worker/` — one Cloudflare Worker: Hono on `/api/*`, D1 (`DB`), and Workers Static Assets serving `../ui/dist/ui/browser`
  with SPA fallback. No VPS, no other database.
- `ui/` — Angular 22.2 standalone, zoneless, signals, no component library. Theme tokens only in `src/styles.css`.
  `src/app/api.ts` is the only HTTP client; `src/app/models.ts` mirrors `docs/api.md`.

## Rules
- Card fields are bank, optional catalog code and user-defined name, last 4 digits (a string), statement day, and due day. Never collect full card numbers or security codes.
- Cycles are computed in `worker/src/cycles.ts` (pure, table-tested), keyed by `cycleMonth` = `YYYY-MM` of the statement
  date; "today" is the calendar date in `Asia/Ho_Chi_Minh`. The UI does no date math beyond formatting.
- Change the API, `ui/src/app/models.ts` and `docs/api.md` together.
- Every `/api/*` request passes `accessGuard` (Cloudflare Access JWT, team domain + AUD from Worker vars). It fails
  closed; `DEV_BYPASS_ACCESS=1` works only while `ACCESS_AUD` is empty (local `.dev.vars`).
- SQL uses bound parameters only. Schema changes are new files in `worker/migrations/`; never edit an applied one.
- The service worker caches the app shell only (no `dataGroups`): card state is always fetched live.
- Never log tokens, JWTs or request bodies. Secrets go in via `wrangler secret put` / GitHub secrets, never committed.

## Verify (Windows; Angular CLI 22 needs Node ≥ 22.22 — use nvm v26)
- Worker: `cd kira-credit-card/worker && npx vitest run && npx tsc --noEmit -p .`
- UI: `cd kira-credit-card/ui && npx ng test --watch=false && npx ng build`
- Runtime: build the UI, `npx wrangler d1 migrations apply kira-credit-card --local`, then `npx wrangler dev` in
  `worker/` (launch config `kira-credit-card`, port 8787).
