# kira-credit-card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mobile-first PWA that shows, per credit card, whether the current statement is paid, deployed as one Cloudflare Worker with D1 behind Cloudflare Access.

**Architecture:** One Worker: Hono handles `/api/*` against D1; Workers Static Assets serves the built Angular app with SPA fallback. Cycle state is computed by one pure function (`cycles.ts`) and returned by the API, so the UI does no date math. Access guards the hostname; the Worker re-verifies the Access JWT.

**Tech Stack:** Cloudflare Workers + D1 + Wrangler 4, Hono 4, `jose` (JWT), Vitest + `@cloudflare/vitest-pool-workers`; Angular 22.2 standalone, zoneless, signals, `@angular/build:unit-test` (Vitest + happy-dom), `@angular/service-worker`.

**Spec:** `docs/superpowers/specs/2026-12-08-kira-credit-card-design.md`

## Global Constraints

- Module root `kira-credit-card/` with `worker/`, `ui/`, `docs/api.md`, `AGENTS.override.md`.
- Only Cloudflare Workers + D1. No VPS, no Postgres, no link to `kira-bank`/`kira-ui`/MatchMind.
- Card = exactly `bank` (1–60 chars), `last4` (4 digits, a **string**), `statementDay` 1–31, `dueDay` 1–31. Never store more card data.
- "Today" is the calendar date in `Asia/Ho_Chi_Minh`.
- Cycle key is `cycleMonth` = `YYYY-MM` of the statement date.
- UI copy is Vietnamese. States: `Chờ trả`, `Quá hạn`, `Đã trả`, and "Sao kê tới dd/mm" for the next statement.
- Touch targets ≥ 44px, safe-area insets, light/dark follow system.
- No secrets or the owner's email in committed files. Access team domain and AUD are Worker vars/secrets set at deploy.
- Angular versions pinned to `22.2.1` like `kira-memory-ui`.
- Verify only this module. Do **not** commit, push or merge without the owner's explicit go-ahead (repo rule); each task ends with "ready to commit", not a commit.
- Deploy target: the owner's own Cloudflare account (the owner named it in chat). The owner runs `wrangler login` themself; Claude never handles tokens.

## Review Focus

1. **Month ends and year rollover** — S=31 in February clamps to 28/29; D=31 in a 30-day month clamps; S=25 Dec, D=10 → due 10 Jan next year. Tests in Task 1.
2. **Due day equal to statement day** — S=15, D=15 → due the 15th of the **next** month ("first date after"), never the same day. Test in Task 1.
3. **Midnight in Vietnam vs UTC** — at 2026-12-05T17:30Z it is already 06/12 in VN; the 06/12 statement must be current. Test in Task 1 (`todayInVietnam`).
4. **Access session expiring inside the installed PWA** — the API then answers with a redirect/HTML or 401, not JSON. UI must show "Phiên đăng nhập hết hạn — Đăng nhập lại" (full reload), never a JSON parse error. Test in Task 5.
5. **Leading-zero last4 and Vietnamese bank names** — `"0123"` round-trips as a string; `"  Vietcombank "` is trimmed; diacritics kept. Tests in Task 2.

---

### Task 1: Worker scaffold and the cycle rule

**Files:**
- Create: `kira-credit-card/worker/package.json`, `tsconfig.json`, `vitest.config.ts`
- Create: `kira-credit-card/worker/src/cycles.ts`
- Test: `kira-credit-card/worker/test/cycles.test.ts`

**Interfaces:**
- Produces:
  - `type IsoDate = string` (`YYYY-MM-DD`), `type CycleMonth = string` (`YYYY-MM`)
  - `type CycleState = 'WAITING' | 'OVERDUE' | 'PAID'`
  - `interface Cycle { cycleMonth: CycleMonth; statementDate: IsoDate; dueDate: IsoDate }`
  - `interface CycleView extends Cycle { state: CycleState; daysLeft: number }` (negative = days overdue)
  - `interface CardCycles { current: CycleView; overdue: CycleView[]; nextStatementDate: IsoDate }`
  - `todayInVietnam(now: Date): IsoDate`
  - `cycleFor(month: CycleMonth, statementDay: number, dueDay: number): Cycle`
  - `cardCycles(card: { statementDay: number; dueDay: number; createdAt: string }, paidMonths: Set<CycleMonth>, today: IsoDate): CardCycles`
  - `allowedMonths(card, today): CycleMonth[]` — months from the cycle current on `createdAt`'s VN date to the current cycle (inclusive)

- [ ] **Step 1: Scaffold** `package.json` (scripts `test: vitest run`, `dev: wrangler dev`, `deploy: wrangler deploy`), deps `hono`, `jose`; dev deps `wrangler@4`, `vitest`, `@cloudflare/vitest-pool-workers`, `@cloudflare/workers-types`, `typescript`. `npm install`.
- [ ] **Step 2: Write failing tests** in `cycles.test.ts`:

```ts
expect(cycleFor('2026-12', 25, 10)).toEqual({cycleMonth:'2026-12', statementDate:'2026-12-25', dueDate:'2027-01-10'});
expect(cycleFor('2026-12', 5, 25).dueDate).toBe('2026-12-25');
expect(cycleFor('2027-02', 31, 15).statementDate).toBe('2027-02-28');
expect(cycleFor('2028-02', 31, 15).statementDate).toBe('2028-02-29');
expect(cycleFor('2026-03', 31, 31).dueDate).toBe('2026-04-30');
expect(cycleFor('2026-12', 15, 15).dueDate).toBe('2027-01-15');
expect(todayInVietnam(new Date('2026-12-05T17:30:00Z'))).toBe('2026-12-06');

const card = {statementDay: 5, dueDay: 25, createdAt: '2026-12-08T02:00:00Z'};
// open bill issued before the card was added counts
expect(cardCycles(card, new Set(), '2026-12-08').current)
  .toMatchObject({cycleMonth:'2026-12', state:'WAITING', daysLeft:17});
expect(cardCycles(card, new Set(['2026-12']), '2026-12-08').current?.state).toBe('PAID');
expect(cardCycles(card, new Set(['2026-12']), '2026-12-08').nextStatementDate).toBe('2027-01-05');
// January statement issued, December unpaid and past due → both shown
const jan = cardCycles(card, new Set(), '2027-01-06');
expect(jan.current?.cycleMonth).toBe('2027-01');
expect(jan.overdue.map(c => c.cycleMonth)).toEqual(['2026-12']);
// past due without payment
expect(cardCycles(card, new Set(), '2026-12-26').current).toMatchObject({state:'OVERDUE', daysLeft:-1});
// no look-back before the card's first cycle
expect(cardCycles({statementDay: 20, dueDay: 5, createdAt: '2026-12-08T00:00:00Z'}, new Set(), '2026-12-08').overdue).toEqual([]);
expect(allowedMonths(card, '2027-01-06')).toEqual(['2026-12','2027-01']);
```

- [ ] **Step 3: Run** `cd kira-credit-card/worker && npx vitest run test/cycles.test.ts` → FAIL (module missing).
- [ ] **Step 4: Implement `cycles.ts`.** Pure date math on UTC `Date` from `YYYY-MM-DD` (no local time). `todayInVietnam` via `Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Ho_Chi_Minh'})`. Current cycle = this month's cycle if its statement date ≤ today, else last month's. `current` always exists (the card's first allowed month is the cycle current on its creation date); a paid current cycle is shown as "Sao kê tới" `nextStatementDate`. `overdue` = unpaid allowed cycles before current whose due date < today. *(Learning mode: the owner writes the `state`/`daysLeft` decision inside `cardCycles` — leave one `TODO(human)` there.)*
- [ ] **Step 5: Run** the same command → PASS. Ready to commit.

### Task 2: D1 schema, card repository and API

**Files:**
- Create: `kira-credit-card/worker/wrangler.jsonc`, `migrations/0001_init.sql`
- Create: `src/index.ts` (Hono app + `export default`), `src/cards.ts` (routes + SQL), `src/validate.ts`
- Test: `test/api.test.ts`, `test/env.d.ts`

**Interfaces:**
- Consumes: Task 1 `cardCycles`, `allowedMonths`, `todayInVietnam`.
- Produces:
  - `type Env = { DB: D1Database; ASSETS: Fetcher; ACCESS_TEAM_DOMAIN: string; ACCESS_AUD: string; DEV_BYPASS_ACCESS?: string }`
  - JSON `CardDto = { id: number; bank: string; last4: string; statementDay: number; dueDay: number; current: CycleView; overdue: CycleView[]; nextStatementDate: string }`
  - Error body `{ message: string }` (Vietnamese)
  - Routes exactly as spec §API, payment path param `:cycleMonth`.

- [ ] **Step 1: Write** `wrangler.jsonc`: `name: "kira-credit-card"`, `main: "src/index.ts"`, `compatibility_date: "2026-12-01"`, `d1_databases: [{binding:"DB", database_name:"kira-credit-card", database_id:"<set in Task 7>", migrations_dir:"migrations"}]`, `assets: {directory:"../ui/dist/ui/browser", binding:"ASSETS", not_found_handling:"single-page-application", run_worker_first:["/api/*"]}`. Migration = spec §Data verbatim (with `cycle_month`). `vitest.config.ts` uses `cloudflareTest` pool, applying migrations via `readD1Migrations` in setup.
- [ ] **Step 2: Write failing API tests** (with `DEV_BYPASS_ACCESS="1"` in the test env; time frozen with `vi.setSystemTime(new Date('2026-12-08T03:00:00Z'))`):
  - `POST /api/cards {bank:"  Vietcombank ", last4:"0123", statementDay:5, dueDay:25}` → 201, body `bank === "Vietcombank"`, `last4 === "0123"`.
  - `POST` with `last4:"123"`, `"12a4"`, `statementDay:0`, `dueDay:32`, `bank:""` → each 400 with a non-empty `message`.
  - `GET /api/cards` after creating a paid card and an unpaid one → unpaid first; order overdue → waiting (soonest due first) → paid (soonest next statement first).
  - `PUT /api/cards/:id/payments/2026-12` twice → 204 both, one row. `DELETE` → 204, card back to `WAITING`.
  - `PUT .../payments/2027-01` (future) and `.../2026-10` (before card) → 400. `PUT .../payments/2026-13` → 400.
  - `PUT /api/cards/:id` changing `statementDay` 5→20 keeps `2026-12` paid. `DELETE /api/cards/:id` → 204 and its payments gone. Unknown id → 404.
- [ ] **Step 3: Run** `npx vitest run test/api.test.ts` → FAIL.
- [ ] **Step 4: Implement** routes in `cards.ts` with bound parameters only; `PRAGMA foreign_keys` is on in D1, so rely on `ON DELETE CASCADE`. `PUT payments` uses `INSERT OR IGNORE`; month checked against `allowedMonths`. Unknown JSON fields ignored, wrong types → 400.
- [ ] **Step 5: Run** both test files → PASS. Ready to commit.

### Task 3: Access JWT check

**Files:**
- Create: `kira-credit-card/worker/src/access.ts`
- Modify: `src/index.ts` (mount middleware on `/api/*`)
- Test: `test/access.test.ts`

**Interfaces:**
- Produces: `accessGuard(): MiddlewareHandler<{ Bindings: Env }>`

- [ ] **Step 1: Failing tests:** with bypass off, `GET /api/cards` with no `Cf-Access-Jwt-Assertion` → 401 `{message}`; with a JWT signed by a test key whose JWKS is injected, wrong `aud` → 401, correct `aud`+`iss` → 200. `DEV_BYPASS_ACCESS="1"` → 200 without a header **only** when `ACCESS_AUD` is empty (bypass refused when Access is configured).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** with `jose.jwtVerify(token, createRemoteJWKSet(new URL(`${ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`)), {issuer: ACCESS_TEAM_DOMAIN, audience: ACCESS_AUD})`; JWKS getter injectable for tests. Never log the token.
- [ ] **Step 4: Run** all worker tests → PASS. Ready to commit.

### Task 4: Angular app shell, API client and card list

**Files:**
- Create: `kira-credit-card/ui/` via `npx @angular/cli@22.2.1 new ui --standalone --zoneless --style=css --routing=false --ssr=false --skip-git`, then align `package.json` with `kira-memory-ui` (Vitest + happy-dom).
- Create: `src/app/api.ts`, `src/app/models.ts`, `src/app/card-list.ts`, `src/app/card-row.ts`, `src/styles.css`
- Test: `src/app/card-list.spec.ts`, `src/app/api.spec.ts`
- Proxy: `proxy.conf.json` → `/api` to `http://localhost:8787` (wrangler dev).

**Interfaces:**
- Consumes: Task 2 `CardDto`, error `{message}`.
- Produces: `models.ts` mirrors `CardDto`/`CycleView`; `Api` service with `list(): Promise<CardDto[]>`, `create(input: CardInput)`, `update(id, input)`, `remove(id)`, `markPaid(id, cycleMonth)`, `unmarkPaid(id, cycleMonth)`; `type CardInput = {bank: string; last4: string; statementDay: number; dueDay: number}`; `class SessionExpiredError`.

- [ ] **Step 1: Failing tests:** `card-list.spec` renders a fixture of 3 cards → shows `•••• 0123`, badges `QUÁ HẠN`/`CHỜ TRẢ`/`ĐÃ TRẢ`, "Hạn 25/12 · còn 17 ngày", "trễ 3 ngày", "Sao kê tới 05/01"; header summary "1 quá hạn · 1 chờ trả"; empty list shows "Chưa có thẻ nào" with an add button.
- [ ] **Step 2: Run** `cd kira-credit-card/ui && npx ng test --watch=false` → FAIL.
- [ ] **Step 3: Implement** list with signals; date text formatted `dd/MM` from ISO strings without `Date` timezone shifts. Visual direction: run the `ui-consistency` / `frontend-design` skills — friendly, mini bank-card rows, state colour as left accent (red / amber / green-muted), system light/dark.
- [ ] **Step 4: Run** → PASS. Ready to commit.

### Task 5: Add/edit sheet, mark paid, undo, session expiry

**Files:**
- Create: `src/app/card-sheet.ts`
- Modify: `src/app/card-list.ts`, `src/app/api.ts`
- Test: `src/app/card-sheet.spec.ts`, extend `api.spec.ts`, `card-list.spec.ts`

**Interfaces:**
- Consumes: Task 4 `Api`, `CardInput`, `SessionExpiredError`.

- [ ] **Step 1: Failing tests:**
  - Sheet: `last4` input has `inputmode="numeric"`, `maxlength="4"`; Save disabled until 4 digits + bank + both days; edit mode prefills and shows "Xoá thẻ" (confirm before calling `remove`).
  - List: tapping "Đã trả ✓" calls `markPaid(id, current.cycleMonth)` and refreshes; overdue previous cycle has its own button; tapping a paid badge asks "Bỏ đánh dấu đã trả?" then calls `unmarkPaid`.
  - API: response that is not JSON, or status 401, or `redirected` to a `cloudflareaccess.com` URL → throws `SessionExpiredError`; list then shows "Phiên đăng nhập hết hạn" with "Đăng nhập lại" doing `location.reload()`. A 400 shows the server `message`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (bottom sheet via native `<dialog>`; bank field uses a `<datalist>` of common VN banks: Vietcombank, Techcombank, VPBank, ACB, MB, TPBank, VIB, Sacombank, HSBC, Shinhan, BIDV, VietinBank). **Step 4: Run** → PASS. Ready to commit.

### Task 6: PWA and serving from the Worker

**Files:**
- Modify: `ui/angular.json`, `ui/src/index.html`, `ui/src/app/app.config.ts`
- Create: `ui/public/manifest.webmanifest`, icons `ui/public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `ui/ngsw-config.json`

- [ ] **Step 1:** `ng add @angular/service-worker@22.2.1`; `ngsw-config.json` caches the app shell only, **no** `dataGroups` for `/api` (data always live). Manifest: `name: "Thẻ tín dụng"`, `short_name: "Thẻ"`, `display: "standalone"`, `start_url: "/"`, theme/background colours from Task 4 tokens. `index.html`: `<link rel="manifest" href="manifest.webmanifest" crossorigin="use-credentials">` (Access cookie needed), `viewport-fit=cover`, `theme-color`, `apple-touch-icon`, `lang="vi"`.
- [ ] **Step 2: Verify** `cd ui && npx ng build` succeeds and `dist/ui/browser/ngsw.json` exists; then `cd ../worker && npx wrangler dev` with `DEV_BYPASS_ACCESS=1` and empty `ACCESS_AUD`, open `http://localhost:8787` in the browser pane at mobile size (375×812): list renders, add a card, mark paid, reload keeps state, deep link falls back to the SPA. Screenshot for the owner.
- [ ] Ready to commit.

### Task 7: Module docs and rules

**Files:**
- Create: `kira-credit-card/AGENTS.override.md` (scope, rules from Global Constraints, verify: `cd kira-credit-card/worker && npx vitest run`; `cd kira-credit-card/ui && npx ng test --watch=false && npx ng build`)
- Create: `kira-credit-card/docs/api.md` (routes, `CardDto`, errors, sort order)
- Modify: root `CLAUDE.md` "Other modules" list — add `kira-credit-card` (Cloudflare Worker + D1, Angular PWA).
- [ ] Ready to commit.

### Task 8: Provision and deploy (owner's Cloudflare account)

- [ ] **Step 1 (owner):** run `npx wrangler login` in `kira-credit-card/worker` and sign in to the account they named. Claude confirms with `npx wrangler whoami` (shows the account; do not paste tokens).
- [ ] **Step 2:** `npx wrangler d1 create kira-credit-card` → put the returned `database_id` into `wrangler.jsonc`. `npx wrangler d1 migrations apply kira-credit-card --remote` → `0001_init.sql` applied.
- [ ] **Step 3:** build UI, `npx wrangler deploy` → note the `https://kira-credit-card.<subdomain>.workers.dev` URL.
- [ ] **Step 4:** In the dashboard (Workers → kira-credit-card → Settings → Domains & Routes → workers.dev → **Enable Cloudflare Access**), restrict the policy to the owner's email only. Copy team domain and AUD; `npx wrangler secret put ACCESS_AUD`, set `ACCESS_TEAM_DOMAIN` as a var; redeploy. Confirm with the owner before changing anything outside this Worker.
- [ ] **Step 5: Verify:** `curl -s -o /dev/null -w "%{http_code}" https://…workers.dev/api/cards` → `302` (Access redirect) or `401`, never `200`. A direct request with a forged `Cf-Access-Jwt-Assertion` → `401`. Owner signs in on the phone, installs to home screen, adds a card.
