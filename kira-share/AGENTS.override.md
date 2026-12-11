# kira-share — module rules

Scope: `kira-share/` only. A static Vietnamese knowledge-sharing site: cooking recipes (`nau-an`), English idioms and
quick phrases (`tieng-anh`), tips & tricks (`meo-vat`), and Java problems with runnable solutions (`java`).
Public, no backend and no login: saved posts, solved Java problems, known flashcards and the theme live in
localStorage.

- Stack: Vite + TypeScript (strict) + plain DOM/CSS, Vitest (jsdom). Hash routing in `src/router.ts`
  (`#/`, `#/c/<category>?tag=&q=`, `#/p/<id>`, `#/tim?q=`, `#/da-luu`, `#/luyen-tap` flashcards,
  `#/trac-nghiem` quiz, `#/ngau-nhien` redirects to a random post).
- Content is typed data in `src/content/*.ts` (`src/types.ts` is the schema); `src/content/index.ts` registers
  categories and posts. Pages are built in `src/render/`; theme tokens live only in `src/styles.css`.
- Shared interactive buttons (stored-id toggles, share, screen wake lock, print) are in `src/render/actions.ts`;
  pure flashcard/random logic is in `src/practice.ts`, quiz rounds in `src/quiz.ts`, recipe-step durations in
  `src/timers.ts` (rendered as countdown buttons by `src/render/timer.ts`).
- Share pages: the Vite plugin in `vite.config.ts` writes `p/<id>/index.html` per post (Open Graph tags from
  `src/share-page.ts`, then a redirect to `#/p/<id>`) so link previews differ per post; the dev server serves the same.

## Rules
- Static site only: no server calls, no cookies, no analytics, no third-party CDNs or web fonts at runtime.
- Build DOM with `h()` from `src/dom.ts` (text via text nodes); never use `innerHTML`.
- Post ids are unique kebab-case ASCII (they are URLs; never rename a published id). Tags are lower-case kebab-case.
- Every Java `code` is a complete Java 21 file with `public class Main` whose output equals the samples' `output`
  lines in order — `src/content/content.test.ts` compiles and runs each one when a JDK is on PATH.
- English items: `phrase` is the English text, `title` its Vietnamese gloss; give at least one example. Titles are quiz
  prompts, so keep each one distinct from every other item's meaning.
- Recipe steps: write waiting times as `<n> phút` / `<n> giờ` (ranges `30–45 phút` allowed) only where a cook
  actually waits — each becomes a timer button.
- Every interpolated value in `sharePageHtml` goes through `escapeHtml`.
- localStorage keys are `kira-share:saved`, `kira-share:solved`, `kira-share:known` and `kira-share:theme`; access
  them only through `src/storage.ts`.
- Browser APIs that may be missing (Web Share, Wake Lock, clipboard) degrade quietly: hide the control or fall back.
- Pages that rebuild their controls on click must restore keyboard focus (see `data-key` in `practice-page.ts`).
- Running timers and the wake lock are released on every route change (`src/main.ts`).

## Verify
- `cd kira-share && npm test && npm run typecheck`
- UI changes: `npm run build`, then look at it in the browser (launch config `kira-share`, port 4210).
