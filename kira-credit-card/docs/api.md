# kira-credit-card API

All routes are under `/api`, JSON in and out, and require a valid Cloudflare Access session
(`Cf-Access-Jwt-Assertion`). Errors are `{ "message": "<Vietnamese text>" }`.
The Worker takes ownership from the verified token's subject. Each user sees and manages only their own cards and payments.

| Status | When |
|---|---|
| 400 | invalid body, field or cycle month |
| 401 | missing or invalid Access user token (`Chưa đăng nhập`) |
| 404 | card missing or owned by another user |

## Types

```ts
type CycleState = 'WAITING' | 'OVERDUE' | 'PAID';
interface CycleView {
  cycleMonth: string;    // 'YYYY-MM' — month of the statement date, the cycle's key
  statementDate: string; // 'YYYY-MM-DD'
  dueDate: string;       // first date after the statement whose day is dueDay (clamped to month end)
  state: CycleState;     // PAID if marked; else WAITING while today <= dueDate; else OVERDUE
  daysLeft: number;      // dueDate - today (Asia/Ho_Chi_Minh); negative = days overdue
}
interface CardDto {
  id: number; bank: string; last4: string; statementDay: number; dueDay: number;
  bankCode: string | null;
  cardName: string | null;
  current: CycleView;          // cycle with the latest statement date <= today
  overdue: CycleView[];        // older unpaid cycles (one may be due today), never before the card's first cycle
  nextStatementDate: string;   // statement date after the current cycle
}
interface CardInput {
  bank: string; last4: string; statementDay: number; dueDay: number;
  bankCode?: string | null;
  cardName?: string | null;
}
interface Bank {
  code: string; bin: string; shortName: string; name: string; logoPath: string | null; active: boolean;
}
```

`CardInput` accepts exactly four digits as a string for `last4` and integers 1–31 for both days.
Manual `bank` is trimmed and must contain 1–60 characters. A selected `bankCode` uses the catalog's
short name, with a 400 response for unknown codes. An inactive code is valid only on a card already linked to it.
`cardName` is trimmed and limited to 80 characters. Null or whitespace clears it.

On update, omitting `cardName` preserves the saved label. Omitting `bankCode` preserves the saved code for
an unchanged bank name. A changed name links to a unique active catalog match by code, short name, or legal name.
Sending `bankCode: null` explicitly saves manual entry.

## Routes

- `GET /api/banks` returns `Bank[]`, including inactive entries for existing cards. `logoPath` is same-origin.

- `GET /api/cards` → `CardDto[]`, sorted: overdue (oldest due first) → waiting (soonest due first) → paid (soonest next
  statement first).
- `POST /api/cards` `CardInput` → `201 CardDto`.
- `PUT /api/cards/:id` `CardInput` → `200 CardDto`. Payments are kept (they are keyed by month).
- `DELETE /api/cards/:id` → `204`; its payments are deleted with it.
- `PUT /api/cards/:id/payments/:cycleMonth` → `204`, idempotent.
- `DELETE /api/cards/:id/payments/:cycleMonth` → `204`.
  Both payment routes accept only months from the card's first cycle to the current one.

## Existing cards

Migration `0002_card_ownership.sql` keeps existing cards and payments in D1. Set the Worker secret
`LEGACY_OWNER_EMAIL` to the prior owner's Cloudflare Access email before deploying the new Worker.
The first authenticated API request from that email assigns unowned cards and their linked payment history
to that user's Access subject. Unassigned cards stay hidden until then. Other users cannot claim or access them.

## Refresh the bank catalog

Migration `0004_seed_banks.sql` installs the initial VietQR snapshot and backfills eligible cards.
The backfill links a unique normalized code or name and preserves saved card IDs, owners and payments.

From `worker/`, run `node scripts/seed-banks.mjs` with Node 24 or newer to refresh `seed/banks.json`,
versioned logo files in `ui/public/bank-logos/`, and `seed/banks.sql`. The script leaves the current
snapshot in place if VietQR fails or returns an empty list. Keep existing logo files for deployed and cached references.

Ship the new static assets with the Worker before applying the generated SQL.
Use `npx wrangler d1 execute kira-credit-card --remote --file=seed/banks.sql` to apply it to production,
or use `--local` for a local database. Keep the initial migration intact.
