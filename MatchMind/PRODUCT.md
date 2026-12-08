# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One operator: the owner is the admin and the only real reader. Viewer accounts exist (admin-created, no public
sign-up) but are rare or test accounts; do not design for an outside audience.

The operator opens MatchMind to decide whether to act on a pick: today's pending picks, their odds, line, stated
probability and edge over the market, and the live state of matches in play. Model comparison, prompt tuning and
pipeline health are supporting jobs that feed that decision.

## Product Purpose

MatchMind ("AI Football Intelligence Platform") receives football predictions (pre-match and live) from external AI
agents through secured callback APIs, stores every snapshot unchanged, settles each pick against the real result with a
deterministic engine, and shows how each AI model performs across matches, markets and leagues.

Success: the operator can tell, quickly and with trustworthy numbers, whether a given pick is worth betting, backed by
that model's settled track record.

## Positioning

Every number is auditable. Predictions are immutable snapshots, settlement is a pure versioned engine with
append-only results, and external AI calculations are advisory only. The operator judges a pick against a model's
record that no agent can rewrite after the fact.

## Operating Context

- AI agents (e.g. `openclaw`) post predictions, results and settle requests with per-provider keys
  (`mmk_<keyId>_<secret>`); a `RESULTS`-scoped feeder settles pending picks.
- Agents that cannot reach the API append rows to a private Google Sheet (Apps Script `docs/google-sheet/MatchMind.gs`),
  or reply `CANNOT_CALL_API` with a JSON body for **Import prediction**.
- Prompt Notes holds the versioned prompts the agents use; **Reports > Prompt tuning** and **Copy for AI agent** feed
  prompt revision.
- Account Management imports transaction rows from screenshots through the sheet.
- Self-hosted Docker stack behind a TLS reverse proxy; admin-only Grafana log monitor at `/monitor/`.

## Capabilities and Constraints

- Screens: Dashboard, Matches, Predictions, Models, Providers, Reports (incl. Prompt tuning), Parlays, Account, Prompts,
  Import, Visitors, API Logs, Activity, Settings.
- Markets and terms in use: 1X2, handicap/line, over/under, corners, BTTS, next goal, parlays, edge over the market,
  hit rate, ROI on staked.
- Odds, lines and probabilities are exact decimals; times are UTC.
- Missing numbers render as `—`, never `0`. Errors show the API `message`. Reports stay full-width and dense.
- Web stack: Angular 22 standalone, zoneless + signals, native HTML plus the in-house kit (`shared/kit.ts`), Chart.js,
  PrimeIcons. No component library (PrimeNG 20.x+ needs a licence key).
- **Open decision: bilingual UI (English + Vietnamese).** The operator wants both languages with a switch. Current UI
  is English only (`lang="en"`) with no i18n infrastructure yet; mechanism, default language and which terms stay
  English (market names such as 1X2, BTTS, ROI) are undecided.

## Brand Commitments

Name "MatchMind", tagline "AI Football Intelligence Platform". No logo, voice guide or visual identity has been made
binding.

## Evidence on Hand

- Real data lives in the running stack (PostgreSQL `matchmind_db`); sample payloads in `docs/samples/*.json`.
- Backlog screenshots in `docs/backlog-screenshots/`.
- No testimonials, external users, published win rates or benchmarks exist. Never invent performance figures, hit
  rates or ROI for display.

## Product Principles

1. The pick decision comes first: the fastest path is from "what is pending now" to "is this one worth it".
2. Trust is shown, not claimed: every figure traces to stored snapshots and settled results; advisory AI numbers are
   labelled as advisory.
3. Never fake precision: missing data reads as missing, and odds/probabilities keep their exact values.
4. Density over decoration: one expert operator reads full-width, dense tables and reports.
5. Operations stay one click away but out of the way of the betting decision.
