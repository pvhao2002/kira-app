# Repository Guidelines

## Project Structure & Module Organization

This monorepo contains independent backend services and frontend apps. Java 21 Spring Boot services live in `kira-gateway`, `kira-queue`, `kira-producer`, `kira-data-manager`, `kira-crawl-java`, `kira-websocket`, and shared entities/schema code in `kira-schema`. Each Java service owns its own `pom.xml`, `src/main`, and `src/test` tree. The Angular web app is in `kira-ui`, with source under `kira-ui/src` and assets under `kira-ui/src/assets`. The Expo/React Native app is in `mobile-app`, with routes in `mobile-app/app`, shared UI in `mobile-app/components`, and assets in `mobile-app/assets`. The text-to-speech and picture pages with their readers and painters (Python 3.12, `uv`) are in `kira-tts`. The Colab/Kaggle notebook for affiliate videos is in `kira-affiliate`. Infrastructure and operations files live in `docker-compose*.yml`, `nginx`, `monitoring`, `mysql`, `scripts`, and `docs`.

## Build, Test, and Development Commands

For backend changes, compile only the affected Maven project and treat compile success as the required verification. Run commands inside the changed service directory, for example `cd kira-gateway` then `.\mvnw compile`. Do not run full test suites, package builds, Angular compilation, mobile linting, or unrelated module checks unless the user explicitly asks. Exception: under the dev-workflow skill (or the `plan-to-verify` workflow), write and run the focused tests for the code you change (TDD) and include them in verification. This exception also applies where a module's `AGENTS.override.md` says not to run tests; the rest of that override still holds. Use `docker compose up -d` only when local infrastructure is needed for manual runtime checks.

## Coding Style & Naming Conventions

Use existing package and folder conventions. Java code follows standard Spring layering with `Controller`, `Service`, `Repository`, `Config`, and DTO suffixes. Test classes should end in `Test`. TypeScript uses two-space indentation and single quotes where configured; `kira-ui/.editorconfig` and Prettier settings define frontend formatting. Angular component files use lowercase hyphenated names, such as `match-detail.ts`.

## Commit & Pull Request Guidelines

Git history uses Conventional Commit prefixes such as `feat:`, `fix:`, `docs:`, `chore:`, and `refactor:`. Keep commits scoped to one concern. Pull requests should describe the change, list affected modules, include test results, link related issues when available, and add screenshots for visible UI changes.

## Security & Configuration Tips

Do not commit real secrets. Use `.env.example`, `.env.host-dev.example`, `.env.compose-apps.example`, and `.env.ec2.example` as templates. Keep generated logs, uploads, build output, and dependency folders out of review unless the change explicitly concerns them.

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

