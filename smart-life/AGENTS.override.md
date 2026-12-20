# smart-life — module rules

Scope: `smart-life/` only. A Vietnamese buying-guide site (articles, product cards, affiliate links, search) with a
Back Office. Spec: `docs/SMART_LIFE_SPEC.md` (v1.1). Build plan: `docs/SMART_LIFE_PLAN.md`. Read both before a task.

- `smart-life-api` — Java 21, Spring Boot 3.5.16, PostgreSQL 17 + pgvector, Flyway, `JdbcClient` (no JPA), Spring
  Security + Spring Session JDBC, Caffeine. Package `com.kira.smartlife`, one package per capability: `identity`,
  `editorial`, `catalog`, `affiliate`, `discovery`, `publishing`, `media`, `analytics`, `jobs`, plus `common`, `config`.
- `smart-life-web` — Next.js App Router (public site). `smart-life-admin` — Angular 22.2.1 Back Office.
- `infra/` — Nginx, DB init, scripts, runbooks. `docker-compose.yml` — the dev stack.

## Rules
- The API is the only place that enforces rules. Every side effect after a commit goes through the outbox
  (`jobs/OutboxWriter`, same transaction as the business write).
- Money is `bigint` VND in the DB and `BigDecimal` scale 0 in Java, never float/double. Unknown price is NULL.
- Error body is always `{status, code, message, fieldErrors, traceId}` (`common/ApiError`). Versioned writes need
  `If-Match` (428 missing, 412 stale); publish/import/retry need `Idempotency-Key` (`common/IdempotencyService`).
- Roles: `EDITOR < REVIEWER < ADMIN`. In P0 catalog/offer/link/collection/CSV writes need REVIEWER+.
- Store `timestamptz`, compute in UTC, input/display in `Asia/Ho_Chi_Minh`.
- Secrets come from `*_FILE` env vars (read by `config/SecretFileEnvironment`); never hard-code or log them. Never log
  tokens, passwords, cookies, Authorization, raw search queries or full affiliate URLs.
- Resource names (containers, volumes, network, jobs, cache keys, secrets) start with `smart-life`.
- Never touch the MySQL of `kira-affilate`, the root compose, `kira-gateway` or `kira-schema`.
- Schema changes are new `V<n>__*.sql` files under `smart-life-api/src/main/resources/db/migration`; never edit an
  applied one.

## Verify (only this module; do not run other modules' tests)
- API: `cd smart-life/smart-life-api && ./mvnw.cmd test -Dtest=<Class>` (Testcontainers; Docker must be running).
- Web: `cd smart-life/smart-life-web && npx vitest run <file>`; E2E `npx playwright test <spec>` on the dev compose stack.
- Admin: `cd smart-life/smart-life-admin && npx ng test --watch=false --include=<spec>`.
- Embedding: `cd smart-life/infra/embedding && python -m pytest -q`.

## Dev stack
Create the dev secrets once (gitignored), then start the DB:

```sh
mkdir -p smart-life/secrets
for f in postgres migrator app backup; do openssl rand -hex 24 > smart-life/secrets/sl_${f}_db_password; done
openssl rand -base64 18 > smart-life/secrets/sl_bootstrap_password   # first admin's password (SL_BOOTSTRAP_EMAIL in .env)
docker compose -f smart-life/docker-compose.yml up -d smart-life-db
```
