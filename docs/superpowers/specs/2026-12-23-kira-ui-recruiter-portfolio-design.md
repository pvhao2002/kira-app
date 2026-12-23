# kira-ui recruiter portfolio, English + Vietnamese — design

Date: 2026-12-23 · Status: approved in chat

## Intent

`kira-ui` is now a single portfolio page (kira.id.vn). It should let a recruiter see who the owner is, where they
work and what they built within one screen or two, in the recruiter's own language, and look formal but friendly.

## Goals

- English and Vietnamese, both hand-written. First visit follows the browser's language order; anything else gets
  English. An EN / VI switch overrides it and is remembered.
- Order: intro, experience, projects (hosting at the end), skills, about and education, contact.
- Kira Crawl, Kira Life and Kira Farm first; the rest in a shorter list. Architecture and features open under
  "Details". Hosting is a short summary with the full diagram under "Details".
- Light, typographic look with one blue accent.

## Content decisions

- Microsoft Point is removed.
- Kira Crawl is described by its queue, workers and reliability. The crawled site is not named and the browser
  fingerprint / clearance lines are gone.
- Nothing is invented: every fact comes from the previous page.

## Non-goals

- Machine translation, more languages, `/en` + `/vi` URLs (search engines will mostly index English), dark mode,
  CV download and headshot (no files yet).

## Approaches

1. **Typed text in the app, switched at runtime (chosen).** No dependency; a missing translation fails the build.
2. Angular's built-in i18n: one build per language and separate URLs, better for search, but needs build and nginx
   changes.
3. Browser / Google machine translation: any language, but unreviewed wording on a CV page.

## Removed

3D background, typing effect, code card, scroll reveal, the `three` package, the icon font, and the unused
`.bank-*` global styles.
