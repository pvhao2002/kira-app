# kira-2sspeed — module rules

Scope: `kira-2sspeed/` only. A Vietnamese 3D racing game for the browser: drift, N2O, five maps, a shop, computer
drivers and online rooms for up to 8. No account: the player types a name.

- `kira-2sspeed-service` — Java 25, Spring Boot 3.5 WebSocket (port 8092). `race` holds the rooms and the race clock
  and knows neither Spring nor Jackson; `ws` connects it to sockets. Everything is in memory: no database, no secrets,
  one instance.
- `kira-2sspeed-ui` — Vite + TypeScript (strict) + three.js, plain DOM/CSS. `sim` physics, tracks, computer drivers;
  `net` socket client; `shop` catalog and save; `view` everything 3D; `ui` pages; `game.ts` one race; `main.ts` ties
  it together.
- Contract between them: `docs/protocol.md`. Change `race/Messages.java`, `race/Frames.java`, `src/net/online.ts`,
  `src/net/frames.ts` and that file together.

## Rules
- Frame rate comes before looks. Budgets with 8 cars on every map: ≤ 90 draw calls, ≤ 180k triangles, ≤ 2 ms of
  main-thread work per frame, ≤ 350 KB gzip before the menu. No lights or shadows that are computed at run time beyond
  one sun and one sky light; no post-processing.
- `src/sim` and `src/net/frames.ts` import neither three.js nor the DOM. Nothing is allocated on purpose in code that
  runs every frame (`sim` steps, `view` updates, `Hud.update`).
- Each player simulates only their own car; the server relays states and decides who finished when. Never make the own
  car wait for the network.
- The order of `CARS`, every list in `ITEMS`, `KINDS` and `MAPS` is wire format and save format: append, never reorder
  or remove. A new map also raises `Rooms.MAPS`.
- Cars differ by a few percent only. After touching physics, a map or a car, `npm test` must still show the test
  driver lapping every map and drifting being worth it on the two hardest ones.
- Player names are cleaned on both sides (`cleanName`, `Names`) and reach the page only as text: build DOM with `h()`
  from `src/ui/dom.ts`, never `innerHTML`.
- Keys: arrows, `Shift` drift, `Ctrl` or `Space` N2O, `R` reset, `F5` ready in a room, `Backspace` back. `W A S D` stay
  free because `Ctrl + W` closes the tab. All of it lives in `src/input.ts`; touch buttons press the same key codes.
- No downloaded models, textures, fonts from a CDN, music, cookies or analytics. Cars and maps are built in code; the
  look of the interface is Vietnamese road furniture (guide signs, plates, kilometre stones, traffic light).
- Nothing from ZingSpeed but the mechanics and the key bindings: no names, art, maps, music or logos.
- Coins, cars and records live in the browser (`localStorage`, key `kira-2sspeed:profile`) and can be edited there;
  that was accepted. Nothing of value may depend on them.
- Rooms run on one thread (`GameLoop`). `Outbound` must never block, and a slow client must never delay the others.

## Verify
- UI: `cd kira-2sspeed/kira-2sspeed-ui && npm test && npm run build`
- Service: `cd kira-2sspeed/kira-2sspeed-service && mvn -q verify` (JDK 25; with 21 add `-Djava.version=21`)
- After changes to pages, driving or online play, look at them: run the service (`mvn spring-boot:run`) and
  `npm run dev` (launch config `kira-2sspeed`, port 4212), then `e2e/solo.mjs` and `e2e/online.mjs` (see `e2e/lib.mjs`).
- Touching a Dockerfile: `python3 -m unittest discover -s scripts -p test_java_security.py` from the repo root.
