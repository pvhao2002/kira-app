# AI parlay: a separate prompt whose picks build one parlay

Date: 2026-12-02. Status: builder-checked, waiting for the user's approval. Calls marked *(call)* were made by the agent and are open to
correction.

## Intent

The user plays parlays (accumulators) with real money. They want an AI agent to pick the legs, accepting low prices
(any price **≥ 1.30**), and MatchMind to keep the parlay and settle it. The flow:

1. On the Parlays page the user clicks **Get prompt parlay**. MatchMind creates an open parlay and returns a prompt
   with that parlay's id in it.
2. Over the next hours the user pastes that prompt into an agent together with odds screenshots of one match at a
   time, pre-match or live. Besides the usual 1X2 / AH / OU / corner odds the user now also screenshots **BTTS** and
   **Double Chance** odds.
3. The agent posts its legs to MatchMind with the parlay id. Every leg received within **3 hours of the parlay's
   creation** (server time when the leg arrives, not kick-off time) joins that parlay; later legs are refused.
4. When the matches have results (entered the existing way), the legs and the parlay settle on their own.

## Goals

- A new prompt template, independent of the current prediction prompt: no 1.66–1.90 window, no edge gate, no TRACK
  RECORD, no Google Sheet.
- Parlay legs are **fully separate from predictions**: they never appear on the Predictions page and never count in any
  report, the TRACK RECORD or prompt tuning. They are seen only on the Parlays page.
- Two new markets: **BTTS** (YES / NO) and **DC** (Double Chance: 1X / 12 / X2).
- At most **two legs per match**: one goal leg (1X2, AH, OU, BTTS, DC) and one corner leg (CORNER_AH, CORNER_OU).
- Every leg's price ≥ 1.30, checked by the server.

## Non-goals / anti-goals

- No change to the predictions table, its ingestion, or the ~32 queries that read predictions. Failure = a parlay leg
  shows up in any prediction statistic.
- BTTS / DC are not added to the prediction API or its DB checks: they exist only for parlay legs.
- No admin recalculate / override for AI legs: a leg follows its match's result; fixing the result fixes the leg.
- No track record or learning loop for the parlay prompt (not asked for).
- No odds aggregation across bookmakers, no stake advice.

## Approaches considered

- **A. Parlay legs as predictions with a `parlay_id` flag**, filtered out of every report. Reuses ingestion and
  settlement fully, but every one of ~32 prediction queries must remember the filter; one miss leaks low-price picks
  into the stats.
- **B. Own table and own endpoint for AI legs, settled on read with the pure `SettlementEngine` (chosen by the user).**
  Existing prediction code and reports are untouched, so the stats stay clean by construction. Costs: its own
  validation and idempotency, no per-leg recalculate/override, and the Parlays page shows two leg kinds.
- C. A fully separate system with its own matches: rejected, it would duplicate most of the module.

## Design (B)

### Data (new Flyway migration, next free `V<n>`; V46 is the highest on 2026-12-02)

- `parlays` gains `closes_at TIMESTAMPTZ NULL` (= `created_at + 3h` for a parlay made by the button; NULL for a
  manual parlay) *(call: a column rather than a computed rule, so the window is visible and checkable in SQL)*. Also a
  `kind` would be redundant: `closes_at IS NOT NULL` marks an AI parlay.
- New table `parlay_ai_legs`: `id`, `parlay_id` (FK, cascade delete), `match_id` (FK `matches`), `market`, `pick`,
  `line` (NUMERIC, NULL for 1X2 / BTTS / DC), `price` NUMERIC CHECK ≥ 1.30, `stage` (PRE_MATCH | LIVE),
  `settlement_basis` (FULL_MATCH | REMAINING_MATCH), `score_at_capture_home/away`, `corners_at_capture_home/away`,
  `match_minute`, `probability` NUMERIC NULL, `reasoning` TEXT NULL, `received_at` TIMESTAMPTZ DEFAULT now().
  - DB checks: market IN (1X2, AH, OU, BTTS, DC, CORNER_AH, CORNER_OU); pick valid for the market; line present
    exactly for AH / OU / CORNER_*; REMAINING_MATCH requires the capture score (corners for CORNER_AH).
  - A generated or stored `market_group` (GOAL | CORNER) with UNIQUE (`parlay_id`, `match_id`, `market_group`): two
    legs per match at most, one of each group.
- Manual parlays (V39 `parlay_legs`, `ParlayController.create`'s `SAME_MATCH` check) stay as they are: one pick per
  match *(call: the user's "goal + corner per match" was said about the AI parlay; leaving V39 avoids a migration on
  existing data and a behaviour change on an existing endpoint)*.
- Matches created only by an AI leg are ordinary `matches` rows: they appear on the Matches page (with 0 predictions)
  and in the dashboard's overdue-matches count, which is where their result gets entered *(call: these are operational
  views, not prediction statistics)*.

### Results (as the user decided)

- `SettlementService.unsettledMatches()` (the Google Sheet SETTLE tab, `GET /external/matches/unsettled`) also lists
  matches that have AI legs and still no final result (same filters: kick-off over 2 h ago, not cancelled or archived).
  One row per match: a match with both prediction picks and AI legs appears once; `pendingPicks` counts both
  *(call)*. This is an operational query, not a statistic, so it is allowed to change.
- A leg settles from its match row on read, so a match also played as a single bet (prediction) settles the parlay leg
  from that same result. A leg's match is created through the same upsert as predictions and linked to its fixture
  (`FixtureService.linkOnIngest`), so a result posted for the same fixture under another provider propagates to it as
  it does today.

### Settlement basis (as the user stated)

- 1X2, DC, BTTS, OU, CORNER_OU: always **FULL_MATCH**, pre-match or live.
- AH, CORNER_AH: **FULL_MATCH** pre-match, **REMAINING_MATCH** live (goals/corners scored after capture). A live AH leg
  therefore requires `scoreAtCapture` (CORNER_AH: `cornersAtCapture`).
- The server derives the basis from market + stage; the agent does not send it.

### SettlementEngine

- Add BTTS (YES wins when both final scores > 0) and DC (1X = home win or draw, 12 = not a draw, X2 = away win or
  draw), both on the final score, no line. Bump `VERSION` to `settle-v3`; add table cases to `SettlementEngineTest`.
- The engine stays pure. Existing prediction validation keeps rejecting BTTS / DC because the predictions table's
  CHECK and `PredictionValidator` are unchanged.

### API

- `POST /api/v1/parlays/ai` (signed-in user, same roles as the existing `POST /parlays`), body `{ stake? }` →
  `201 { id, closesAt, prompt }`. Creates the parlay with `closes_at = now + 3h` and returns the parlay prompt rendered
  like `GET /prompts/{id}/for-agent` (base URL, prompt version, key rules unchanged) plus `{{PARLAY_ID}}` filled in.
- `POST /api/v1/external/parlays/legs`, body carries `parlayId` (PROVIDER key with the existing `PREDICTIONS` scope, so current agent keys
  work unchanged *(call)*; the parlay's UUID is the capability, as with other ids; audited like other external
  callbacks, strict binding). Like every prompt since V31 the agent does not call the API: it appends one row to the
  sheet's MatchMind tab (path `/api/v1/external/parlays/legs`) and the sheet script sends it with its key. The script
  only forwards paths matching `/api/v1/external/[a-z/]+`, hence the id in the body:
  body = the match (same shape and rules as the prediction payload's `match`: `externalMatchId?`, league, teams,
  `startTime?`, status), `stage`, `matchMinute` + `currentScore` (+ `currentCorners`) when LIVE, and `legs[]` (1–2
  items: market, pick, line?, price, probability?, reasoning?).
  - The match is found or created through the same upsert rules as prediction ingestion (refactor `upsertMatch` out of
    `PredictionIngestionService` into a shared match service instead of copying it), including `MATCH_ALREADY_FINAL`.
  - Errors: `404 PARLAY_NOT_FOUND`; `409 PARLAY_CLOSED` when now > `closes_at` or the parlay is manual;
    `400 VALIDATION_ERROR` for price < 1.30, bad pick/line, missing capture score, two legs of one group in a body;
    `409 LEG_EXISTS` when the parlay already has a different leg of that group for that match. Re-sending an identical
    leg returns `200` with the existing leg (retry-safe).
  - Response: the stored legs and the parlay's current total odds.
- `GET /api/v1/parlays` returns both kinds. A leg gains `kind` (PICK | AI), `stage`, `basis`; AI legs have no
  `pickId` / `predictionId`. AI legs are settled on read: build `SettlementEngine.Input` from the match row and the
  leg, then the existing `ParlayController.settle` combines legs. A parlay also returns `closesAt` (and whether it is
  still open).
- **An AI parlay with 0 or 1 legs when its window closes is VOID** (stake returned: payout = stake, profit 0), as the
  user decided. While still open it shows as open/PENDING. Manual parlays always have ≥ 2 legs and are unaffected.
- `docs/API_DOCUMENTATION.md`, `core/models.ts`, `docs/samples/*.json` change together, per the module rules.

### Prompt

- New template `AI_PARLAY` seeded by migration ("AI Parlay Prompt"), editable on the Prompts page like the others.
- Placeholders: `{{MATCHMIND_SHEET_URL}}`, `{{PROMPT_VERSION}}`, `{{PARLAY_ID}}` (new; filled only by `POST /parlays/ai`).
- Content (agent-written draft, the user edits it later): read the screenshots (1X2, AH, OU, corners, BTTS, DC; decimal
  conversion rules as in existing prompts); estimate each outcome's probability; pick at most one goal leg and one
  corner leg for the match, preferring the **highest probability of winning** among prices ≥ 1.30; skip the match
  (post nothing) when no price ≥ 1.30 is a confident pick *(call: "confident" = the agent's probability at least 0.70,
  open to the user)*; deliver the legs as one row of the MatchMind sheet tab, path `/api/v1/external/parlays/legs`, body with
  `"parlayId": "{{PARLAY_ID}}"`; the sheet's status column shows `409 PARLAY_CLOSED` when the window has passed.

### Web

- Parlays page: a **Get prompt parlay** button (optional stake input) → calls `POST /parlays/ai`, copies the prompt to
  the clipboard, shows the new open parlay with its countdown to `closesAt`.
- Parlay cards show AI legs like pick legs, plus stage (and capture score for live AH). Missing numbers render `—`.

## Tests to write

- `SettlementEngineTest`: BTTS and DC table cases (incl. 0-0, cancelled, postponed).
- IT: create AI parlay → post legs → closed after 3 h (clock-controlled) → 409; group uniqueness; price < 1.30 → 400;
  live AH needs capture score and settles on the remaining match; parlay result after results are posted; a closed
  parlay with ≤ 1 leg is VOID; a parlay-only match appears once in `/external/matches/unsettled` and leaves it after
  its result.
- IT: posting AI legs leaves the dashboard, reports, TRACK RECORD and prompt-tuning outputs unchanged.

## Left to the builder

- Names of tables, columns, classes; whether `market_group` is a generated column or set in Java plus a CHECK.
- How the 3 h window is tested (injectable `Clock` or direct `closes_at` update in the IT).
- Exact UI layout of the button and countdown, within `shared/kit.ts`.
