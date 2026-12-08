# kira-credit-card — design

Date: 2026-12-08 · Status: draft, awaiting approval

## Intent

A tiny personal app to answer one question from a phone: **have I paid this card's statement yet?**
The owner already has credit cards modelled in `kira-bank` (statements, payments, cashback, AI import), but that system
is too heavy for this. This app is deliberately the opposite: a card is four fields, and a month is one tap.

It is used almost only on a phone, so mobile layout is the primary design, not a responsive afterthought.

## Goals

- Add a card with exactly: **last 4 digits**, **bank name**, **statement day** (1–31), **payment due day** (1–31).
- Home screen shows every card with the state of its current cycle: *not yet issued / waiting to pay / paid / overdue*,
  the relevant date, and days left. Cards needing action sort first.
- One tap marks the current cycle paid; tap again (with confirm) to undo.
- Edit and delete a card.
- Installable on the phone home screen (PWA), looks and feels like an app.

## Non-goals (v1)

- Amounts, balances, credit limits, transactions, cashback — none of it. (That is `kira-bank`.)
- Reminders / notifications. Possible later via a Worker Cron Trigger; not built now.
- Multiple users, sharing, registration.
- Any link to `kira-bank`, `kira-ui`, MatchMind or a VPS.
- Offline editing. (The PWA shell may load offline; data needs the network.)

## Anti-goals

- Asking for more than the four fields to add a card.
- Storing a full card number, CVV, expiry, or anything a thief could use. Only the last 4 digits.
- A desktop-dense UI squeezed onto a phone.

## Constraints

- Hosting: **Cloudflare Workers only**, database **Cloudflare D1**. No VPS, no Postgres.
- Single user (the owner). Access must be restricted — the Worker URL is public.
- Repo rules apply: secrets only in env / Wrangler secrets, never committed; schema changes are new migration files,
  never edits to applied ones; verify only this module.
- Vietnamese UI. Time zone for "today": `Asia/Ho_Chi_Minh`.

## Approaches considered

- **A. One Worker: Hono API + Angular PWA as static assets** — *chosen by the owner.* One `wrangler deploy`; UI in
  Angular 22 + signals like the other modules (`kira-memory-ui`, `kira-affilate-ui`), so the code is familiar.
  Cost: a heavier bundle than plain HTML, negligible for a few screens.
- **B. Worker renders HTML, no client framework** — lightest and fastest, but every interaction is a page reload or
  hand-written JS, and it departs from how the repo builds UI.
- **C. Cloudflare Pages + Functions** — dropped: Cloudflare now steers new projects to Workers Static Assets, and A
  already puts everything in one place.

## Design

### Layout

New top-level module `kira-credit-card/`:

```
kira-credit-card/
  AGENTS.override.md          module rules + verify commands
  worker/                     Hono app, wrangler.jsonc, D1 migrations, vitest tests
    migrations/0001_init.sql
  ui/                         Angular 22 standalone, zoneless, signals, PWA
  docs/api.md                 API contract (worker ↔ ui)
```

Worker config serves `ui/dist/.../browser` via Workers Static Assets with SPA fallback; `/api/*` goes to Hono.

### Access

Cloudflare **Access** (Zero Trust, free tier) in front of the Worker's hostname, policy = the owner's email, login by
one-time email code. The Worker additionally **verifies the `Cf-Access-Jwt-Assertion` JWT** (team domain + AUD from
env) on every `/api/*` request and returns 401 otherwise, so a misconfigured Access app does not expose data. No
login code or passwords in the app. Local dev uses a bypass flag that only works when not deployed.

### Data (D1 / SQLite)

```sql
CREATE TABLE cards (
  id            INTEGER PRIMARY KEY,
  bank          TEXT    NOT NULL CHECK (length(bank) BETWEEN 1 AND 60),
  last4         TEXT    NOT NULL CHECK (last4 GLOB '[0-9][0-9][0-9][0-9]'),
  statement_day INTEGER NOT NULL CHECK (statement_day BETWEEN 1 AND 31),
  due_day       INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  created_at    TEXT    NOT NULL           -- ISO UTC
);

CREATE TABLE payments (
  card_id     INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  cycle_month TEXT    NOT NULL CHECK (cycle_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'), -- month of the statement date
  paid_at     TEXT    NOT NULL,         -- ISO UTC
  PRIMARY KEY (card_id, cycle_month)
);
```

Cycles are **computed, not stored**. A card issues exactly one statement per month, so a cycle is identified by the
**month of its statement date** (`YYYY-MM`); "paid" is the presence of a `payments` row. Marking paid is an idempotent
insert (`INSERT OR IGNORE`); undo deletes the row. *(Builder-check call: keying by month, not exact date, means editing
a card's statement day keeps its payment history — a paid November stays paid whether the statement day is 25 or 20.)*

### Cycle rule

For a card with statement day `S` and due day `D`, and `today` in `Asia/Ho_Chi_Minh`:

- Statement date for a month = day `S` of that month, clamped to the month's last day (S=31 in February → 28/29).
- Due date for a statement = the first date **after** the statement date whose day is `D` (clamped the same way).
  So S=25, D=10 → due on the 10th of the next month; S=5, D=25 → due the 25th of the same month.
- The **current cycle** is the one with the latest statement date ≤ today, **regardless of when the card was added**:
  a card added on 08/12 with S=5, D=25 immediately shows the 05/12 statement as *Chờ trả*, due 25/12. *(Builder-check
  call: on day one the owner adds cards that already have open bills.)* The state is *not yet issued* only when the
  card is shown a future statement after the current cycle is paid (UI shows "Sao kê tới dd/mm").
- Look-back for overdue cycles never goes earlier than the cycle current on the day the card was added (from
  `created_at`), so a new card does not show months of fake debt. That same window is what
  `PUT /payments/:cycleMonth` accepts, plus never a future month.
- State of the current cycle: paid → **Đã trả**; unpaid and today ≤ due → **Chờ trả** (n ngày nữa); unpaid and
  today > due → **Quá hạn** (n ngày).
- If the **previous** cycle is still unpaid and overdue, the card also shows it, so a missed month is not hidden by
  a new statement.

The rule lives in one pure TypeScript function in the Worker (`cycles.ts`), table-tested with month-end and year-end
cases; the API returns computed state so the UI does no date math.

### API (JSON, all under Access)

- `GET /api/cards` → cards with `current` `{statementDate, dueDate, state, daysLeft}` and optional `overdue` previous
  cycle, sorted: overdue, waiting (soonest due first), not-yet-issued, paid.
- `POST /api/cards` `{bank, last4, statementDay, dueDay}` → 201 card. 400 with a Vietnamese message on invalid input.
- `PUT /api/cards/:id`, `DELETE /api/cards/:id`.
- `PUT /api/cards/:id/payments/:cycleMonth` (`YYYY-MM`) → mark paid (idempotent). `DELETE` same path → undo.
  Rejects a month outside the card's look-back window or in the future.

### UI (mobile first)

```
┌──────────────────────────────┐
│ Thẻ tín dụng            [+]  │
│ 1 quá hạn · 2 chờ trả        │
├──────────────────────────────┤
│ ▌VCB •••• 1234      QUÁ HẠN  │  red accent
│ ▌Hạn 10/12 · trễ 3 ngày      │
│ ▌            [ Đã trả ✓ ]    │
├──────────────────────────────┤
│ ▌TCB •••• 5678     CHỜ TRẢ   │  amber
│ ▌Hạn 15/12 · còn 7 ngày      │
│ ▌            [ Đã trả ✓ ]    │
├──────────────────────────────┤
│ ▌ACB •••• 9012      ĐÃ TRẢ   │  green, muted
│ ▌Sao kê tới 25/12            │
└──────────────────────────────┘
```

- Each card is a large tappable row styled like a mini bank card (bank initial/colour, `•••• last4`).
- Primary action button within thumb reach; minimum 44px touch targets; safe-area insets respected.
- Add/edit in a bottom sheet with: bank (text with suggestions of common VN banks), last 4 (numeric keypad,
  `inputmode="numeric"`), statement day and due day (1–31 pickers). Tap a card → edit sheet with delete.
- Undo "Đã trả" asks for confirmation. Light and dark theme follow the system.
- PWA manifest + icons + service worker for the shell; `theme-color` set; standalone display.

## Provisioning and deploy (in scope)

The owner asked Claude to deploy as well as build. The plan therefore ends with real provisioning steps, each checked:

- The owner signs in first (`wrangler login`, done by the owner on this machine; Claude never handles the token).
- Create the D1 database, apply `migrations/` remotely, `wrangler deploy`.
- Hostname: **`card.kira.id.vn`** (owner's choice, 2026-12-08) as a Worker custom domain; `workers.dev` and preview
  URLs are off, so the Access app on that hostname is the only way in.
- Create a Cloudflare Access app for that hostname with a policy allowing only the owner's email; put the team domain and
  AUD into the Worker's env; confirm an unauthenticated request to `/api/cards` is refused before handing over.
- No secrets are committed; anything secret goes in via `wrangler secret put`.

## Left to the builder

- Exact visual style (palette, type, bank colours) within the mobile-first, friendly brief — run the repo's UI
  skills for this.
- Test runner wiring (vitest for the Worker; Angular's default for the UI).
- Wrangler config details, D1 binding names, local dev script.
- Verify commands to write into `AGENTS.override.md`.
