# kira-ui recruiter portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the About page into a light, recruiter-first portfolio in English and Vietnamese.

**Architecture:** A `LanguageService` holds the current language as a signal and picks the right side of a
`Text = string | {en, vi}` value. All page content lives in two data files; the About component only renders it.

**Tech Stack:** Angular 21 standalone + Signals, Tailwind CSS 4, Vitest through `ng test`.

**Spec:** `docs/superpowers/specs/2026-12-23-kira-ui-recruiter-portfolio-design.md`

## Global Constraints

- No new dependency; `three` and `@types/three` are removed.
- Keep hash routing and the single `''` route.
- Two-space indent, single quotes, 100 columns.
- No commits without the owner's OK.

## Review Focus

- Browser prefers an unsupported language first, then Vietnamese (`['fr', 'vi-VN']`): Vietnamese.
- Browser prefers only unsupported languages, or reports none: English.
- Saved value is no longer a known language: ignored, browser order is used.
- Storage is blocked (private mode): the page still loads and the switch still works.
- Phone width with Vietnamese text (longer words): no sideways scrolling.

---

### Task 1: Language service

**Files:** Create `kira-ui/src/app/services/language.service.ts`, test `language.service.spec.ts` beside it.

**Produces:** `Lang = 'en' | 'vi'`, `Text = string | Record<Lang, string>`,
`detectLang(saved: string | null, preferred: readonly string[]): Lang`,
`LanguageService { lang: Signal<Lang>; set(lang: Lang): void; t(text: Text): string }`.

- [ ] Write tests for the first four Review Focus lines, plus: `set('vi')` stores `kira.lang`, changes `t()` and
  sets `<html lang>`.
- [ ] Run `npx ng test --watch=false`: fails, module missing.
- [ ] Implement; run again: passes.

### Task 2: Content

**Files:** Create `about/about.data.ts` (labels, intro, experience, skills, hosting); modify
`about/projects.data.ts` (`Text` values, `featured`, no `folder`, no Microsoft Point, reworded Kira Crawl).

**Consumes:** `Text`. **Produces:** `UI`, `EXPERIENCE`, `SKILL_GROUPS`, `HOSTING`, `PROJECTS`, `DiagramLayer`.

- [ ] Every sentence has `en` and `vi`; product and technology names stay plain strings.

### Task 3: Page, styles, removal

**Files:** Modify `about/about.ts`, `about.html`, `about.css`, `src/styles.scss`, `src/index.html`,
`package.json`, lockfile, `.claude/launch.json` (macOS entry); delete `about/three-background/`.

**Symbols:** `About` (used by `app.routes.ts` only), `PROJECTS` (used by `about.ts` only), `ThreeBackground`
(used by `about.ts` only). Low risk.

- [ ] Rebuild the template on one diagram template and native `<details>`.
- [ ] Title and description follow the language.
- [ ] `npx tsc --noEmit -p tsconfig.app.json` and the dev server compile cleanly.

### Task 4: Check in the browser

- [ ] Desktop and 375 px, both languages: no console errors, no sideways scroll, switch and reload keep the choice,
  details open, keyboard focus visible, text contrast at least 4.5:1.
