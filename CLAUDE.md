# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository shape

This is a monorepo of independent, separately-versioned services and apps for the "Kira" sports-data / crawling /
finance platform. There is no shared build system — each module builds and is verified on its own.

`kira-bank` is a separate financial product (Kira Life) in the `kira-bank/` folder. This repository tracks its files, so
commits, branches and pushes for it happen here.

## How instructions are layered

`AGENTS.md` at the repo root holds the general rules. **Most module directories also have their own
`AGENTS.override.md`** (`kira-portfolio-3d` uses its own `AGENTS.md`; `kira-bank/kira-life-mobile` has none)
with module-specific scope, change rules, and the exact verification command for that module —
read the override for whatever module you're touching before making changes; it is more specific and takes
precedence over this file for that module. `kira-bank/AGENTS.override.md` governs cross-cutting `kira-bank` work, with
its own children's overrides for the individual apps.

## Build / verify commands

There is no root-level build. Default rule across the whole repo: **verify only the module you changed, and only by
the method its override specifies** — do not run full test suites, packaging, other modules, Docker, or full-stack
builds unless explicitly asked. Exception: under the dev-workflow skill (or the `plan-to-verify` workflow), write and
run the focused tests for the code you change (TDD) and include them in verification. This exception also applies where a
module's override says not to run tests; the rest of that override still holds.

- Any Java module: `cd <module>` then `./mvnw.cmd compile` (Windows). Where the module has no `mvnw.cmd`
  (for example `kira-crawl-java`), use `mvn compile` instead.
- `kira-tts`, `kira-affiliate` (Python): `cd <module>` then `uv run pytest -q`.
- `kira-ui`, `mobile-app`, `kira-bank/kira-bank-ui`: do not run `npm run build`, lint, the full test suite, or a dev
  server unless explicitly requested (focused tests under dev-workflow are allowed); a compile/build is not proof of correct UI behavior — inspect the rendered page/screen when
  runtime QA is authorized.
- `docker compose up -d` only when local infrastructure is actually needed for a manual runtime check.
- For any change to a message contract (queue name, DTO, routing key) between `kira-producer` and `kira-queue`, or an
  API contract shared with `kira-ui`/`mobile-app`/gateway consumers, inspect both sides of the contract in the same
  task even if you can't run the other module.

## Cross-cutting rules (apply everywhere in this repo)

- Money: use `BigDecimal`, never floating point, for anything financial (`kira-gateway` finance APIs, all of
  `kira-bank`). Preserve ledger append-only behavior, settlement idempotency, and ownership checks.
- Never log tokens, passwords, secrets, JWTs, cookies, financial payloads, document contents, or full third-party
  responses. Return domain-specific errors, not stack traces/SQL/internal paths.
- Schema changes are additive migrations, never edits to an already-applied migration (`kira-schema`:
  `src/main/resources/database/migrate`; `kira-bank-service`: Flyway under `src/main/resources/db/migration`).
- Queue/consumer code must be redelivery-safe (ack only after success, no duplicate side effects) and must not put
  slow browser/DB work on the RabbitMQ listener thread.
- Playwright-using services (`kira-queue`, `kira-crawl-java`) must release pages/contexts/streams
  on every path and respect configured pool/timeout limits.
- Secrets/config live in environment variables and `application.yml`/`.env`, never hard-coded; use the `.env*.example`
  files as the shape reference, never commit real secrets.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **kira-app** (28226 symbols, 55948 relationships, 787 execution flows).

> Index stale? Run `node .gitnexus/run.cjs analyze --index-only` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? Bootstrap with `npx`, `bunx`, or `pnpm dlx` — e.g. `bunx gitnexus@latest analyze` (npm 11 npx crash; #1939).

## Rules

- Before editing a function, class, or method, run `impact` upstream (`impact({target: "symbolName", direction: "upstream"})` or `node .gitnexus/run.cjs impact "symbolName" --direction upstream --repo .`) and report callers, processes, and risk.
- Warn the user on HIGH/CRITICAL `risk`; `riskSharedAxes` does not waive it. Compare File/symbol: MCP File omits axes; Graph-RAG expands File.
- `risk: UNKNOWN` means the graph could not answer (callers via plain-object access, dynamic dispatch, cross-language calls; `impact` adds a `riskNote`), not low risk: confirm with a text search before changing or deleting the symbol.
- Before committing, run `detect_changes({scope: "all"})` (CLI: `node .gitnexus/run.cjs detect-changes --scope all --repo .`). `partial: true` or `truncated: true` is not clean (a zero means unseen); re-run. Regression review: `detect_changes({scope: "compare", base_ref: "master"})` or `--scope compare --base-ref "master"`.
- For callers, dependencies, imports, or execution flow, use the graph first: `query({search_query: "concept"})` for concepts, `context({name: "symbolName"})` for a named symbol, `impact` for blast radius. Use text search for empty/`UNKNOWN` results and literals.
- Rename symbols with the `rename` tool, not find-and-replace.
- Security review: `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Resources

| Resource | Use for |
| --- | --- |
| `gitnexus://repo/kira-app/context` | Codebase overview, check index freshness |
| `gitnexus://repo/kira-app/clusters` | All functional areas |
| `gitnexus://repo/kira-app/processes` | All execution flows |
| `gitnexus://repo/kira-app/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
| --- | --- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->

# Default Development Behavior

For implementation, bug fixing, refactoring,
or feature development requests:

- Use the dev-workflow skill as the entry point.
- Let dev-workflow coordinate installed tools and skills.
- Ask only essential requirement questions.
- Do not request confirmation for routine, safe steps.
- Respect mandatory design and safety approvals.
- Continue through implementation and verification
  when all required gates are satisfied.
- Do not commit, push, or merge without user authorization.

When the user asks to run the task as a workflow, use
`.claude/workflows/plan-to-verify.js` (dev-workflow as a
multi-agent pipeline): run `{task, planOnly: true}`, get the
plan approved, then rerun with `{task, plan}`. It stops for
approval on open questions or HIGH/CRITICAL impact risk and
never commits.

For simple questions or explanations:
- Answer normally without invoking the full workflow.
