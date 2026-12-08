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
  current: CycleView;          // cycle with the latest statement date <= today
  overdue: CycleView[];        // older unpaid cycles (one may be due today), never before the card's first cycle
  nextStatementDate: string;   // statement date after the current cycle
}
interface CardInput { bank: string; last4: string; statementDay: number; dueDay: number }
```

`CardInput` rules: `bank` trimmed, 1–60 chars; `last4` a string of exactly 4 digits; days are integers 1–31.
Unknown fields are ignored.

## Routes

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
