# kira-2sspeed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Vietnamese 3D browser racing game with drift, N2O, five maps, a shop, solo bots and online rooms of 8, where the player only types a name.

**Architecture:** The browser simulates its own car at 120 Hz and draws everything with three.js from geometry built in code. A Spring Boot service owns rooms and the race clock and relays 36-byte car states over one WebSocket. nginx serves the app and proxies `/ws` on the same origin.

**Tech Stack:** Vite 8, TypeScript 7 strict, three 0.185, Vitest 5; Java 25, Spring Boot 3.5.16 (`starter-websocket`, `starter-actuator`), JUnit 5; Docker, nginx 1.29.

**Spec:** `docs/superpowers/specs/2026-12-24-kira-2sspeed-design.md`

## Global Constraints

- Module root `kira-2sspeed/` with `kira-2sspeed-service/` (package `com.kira.speed`, port 8092) and `kira-2sspeed-ui/` (dev port 4212, loopback port 4212 on the VPS).
- Nothing from ZingSpeed except mechanics and key bindings. No downloaded models, textures, music.
- UI copy is Vietnamese. Player names reach the DOM only through text nodes; no `innerHTML` anywhere.
- No CDN, font host, cookie or analytics at runtime.
- Keys: `↑ ↓ ← →`, `Shift` drift, `Ctrl` N2O (`Space` too, because macOS uses `Ctrl+←/→`), `R` reset, `F5` ready in a room, `Backspace` back. `W A S D` stay unbound: `Ctrl+W` closes the tab.
- `src/sim` and `src/net/frames.ts` import neither three.js nor the DOM. The service's `race` package imports neither Spring nor Jackson.
- No allocation per frame in `src/sim` steps, view updates or HUD updates.
- Catalog and map indexes are wire format: append, never reorder.
- `localStorage` key `kira-2sspeed:profile`, every access in try/catch.
- Budgets from the spec: ≤ 350 KB gzip before the menu, ≤ 90 draw calls, ≤ 180k triangles in view, ≤ 2 ms main-thread work per frame.
- Commits go to `feat/kira-2sspeed` only, Conventional Commit prefixes. The owner approved push plus PR.

## Review Focus

1. **Keys stuck or stolen by the browser** — holding `Ctrl` for N2O and pressing `R` must reset the car, not reload the page; losing window focus must release every key. Tests in Task 9 (`input.test.ts`).
2. **Tab hidden mid-race** — on return, no burst of simulated time and no spiral; solo resumes where it was, online keeps the race clock. Test in Task 9 (`loop.test.ts`).
3. **Connection drops mid-race** — the car keeps driving and the seat survives 15 s; a stranger cannot take it. Tests in Tasks 5 and 7.
4. **Awkward names** — empty, only spaces, 40 characters, decomposed Vietnamese accents, emoji, `<img onerror>`. Tests in Tasks 4 and 5.
5. **Damaged or old save** — invalid JSON, negative coins, an item id that no longer exists, storage that throws. Tests in Task 4.

---

### Task 1: Scaffold, track builder, five maps

**Files:**
- Create: `kira-2sspeed-ui/{package.json,tsconfig.json,vite.config.ts,index.html,.gitignore}`, `src/sim/{math,track,maps}.ts`
- Test: `src/sim/track.test.ts`

**Interfaces:**
- Produces:
  - `interface MapDef { id; name; level: 1..5; laps; width; path: string; heights: [at: number, y: number][]; pads: [at: number, side: number][]; theme: ThemeId }`. `path` is a list of `120` (straight), `L90@40` / `R90@40` (arc, degrees @ radius) and exactly two `*` straights whose lengths the builder solves so the loop closes. `at` is a fraction of the lap.
  - `interface Track { n; ds; length; x; y; z; tx; tz; k; hw: Float32Array; pads: Pad[] }`, samples about 2 m apart, travel direction `(tx, tz)`, right side `(-tz, tx)`, `k > 0` turns left.
  - `buildTrack(def): Track`; `locate(track, x, z, near, out: Spot)` with `Spot { i, s, d, y, slope }`; `MAPS: MapDef[]` in the order Phố Lồng Đèn, Vịnh Đá Vôi, Đồi Cát Bay, Đèo Mây Trắng, Đô Thị Neon.

- [ ] **Step 1: Write failing tests**, each over every map: the loop closes (gap between last and first sample within 1.5 × `ds`, heading jump < 3°); length 1100–2400 m; radius everywhere ≥ half width + 2 m; two stretches more than 60 m apart along the lap are ≥ both half widths + 3 m apart in plan or ≥ 7 m apart in height; slope ≤ 20 %; every pad lies on the road; `locate` returns `s`, `d` within 0.3 m for points offset from the centre line. A path without exactly two `*`, or one whose solved straight is shorter than 10 m, throws with the map id.
- [ ] **Step 2: Run** `npx vitest run src/sim/track.test.ts` → FAIL (modules missing).
- [ ] **Step 3: Implement.** Solve the two free straights from the closing condition (2×2 linear system), resample evenly, smooth the corner entries, then rebuild tangents and curvature. Heights use a periodic monotone cubic.
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `feat(kira-2sspeed): track builder and five maps`.

### Task 2: Car physics

**Files:** Create `src/sim/car.ts`; Test `src/sim/car.test.ts`, `src/sim/driver.testkit.ts`

**Interfaces:**
- Consumes: `Track`, `locate`.
- Produces:
  - `interface Input { gas; brake; left; right; drift; nitro; reset: boolean }`
  - `interface CarSpec { vMax; accel; handling; drift; nitro: number }` (m/s and factors near 1)
  - `class Car` with public `x y z yaw dir speed vy slip steer s d i progress drifting gauge bottles nitroT boostT miniWindow airborne events`, methods `place(s, d)`, `step(dt, input, raceMs)`, `push(nx, nz, amount)`. `progress` is laps as a float, negative on the grid. `raceMs < 0` is the countdown.
  - Event bits `EV.MINI NITRO BOTTLE WALL START PAD LAND RESET`, cleared by the reader.

- [ ] **Step 1: Write failing tests** with the base spec (`vMax` 46): 90 % of `vMax` between 3 and 7 s and never above 101 % without a boost; N2O passes 125 % of `vMax` within 1.5 s and is back within 3 % of `vMax` 3 s after it ends; drifting turns the travel direction ≥ 1.4 × faster than grip steering at the same speed; 1.2 s of held drift at `vMax` costs 8–40 % of speed and adds ≥ 20 % of the gauge; mini boost fires for a fresh `↑` within 0.5 s of a real drift, not for a held `↑`, a late press or a 0.1 s twitch; a fresh `↑` within −150…+300 ms of GO gives the start boost, a held one does not; bottles stop at 2; a wall is never crossed and a head-on hit costs more than a graze; `R` restores the centre line, the right heading and keeps `progress`; five simulated minutes of random input stay finite and on the road on every map.
- [ ] **Step 2:** a test driver that sees the road like a person (on/off keys, a decision every 100 ms, 120 ms late) finishes a lap on every map, using drift, faster than the same driver without drift on maps 4 and 5.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement** the speed / travel direction / slip model of the spec. **Step 5: Run** → PASS. **Step 6: Commit.**

### Task 3: Bots and race order

**Files:** Create `src/sim/bot.ts`, `src/sim/race.ts`; Test `src/sim/race.test.ts`

**Interfaces:**
- Produces:
  - `class Bot { x y z yaw dir speed s d progress drifting nitroT; constructor(track, skill, seed); place(s, d); step(dt, raceMs, playerProgress) }` — rides the track at corner-limited speed, no key simulation.
  - `gridSpot(index): { s, d }` for 8 places behind the line.
  - `class Race { constructor(track, laps, racers: Racer[]); update(raceMs); order: Racer[]; over: boolean }`, `Racer { slot; progress; finishMs: number | null }`.

- [ ] **Step 1: Write failing tests:** grid places are on the road and ≥ 5 m apart; a finished racer ranks above everyone unfinished, finished ones by time, the rest by progress; crossing the line backwards and forwards does not add a lap; every bot finishes 2 laps on every map; skill orders lap times (`Dễ` slower than `Vừa` slower than `Khó`); on every map the test driver of Task 2 beats `Dễ` and lands within 12 % of `Khó`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit.

### Task 4: Shop and save

**Files:** Create `src/shop/catalog.ts`, `src/shop/profile.ts`; Test `src/shop/profile.test.ts`

**Interfaces:**
- Produces:
  - `CARS: CarItem[]` (8: `{ id, name, price, spec, body }`), `ITEMS: Record<'paint' | 'smoke' | 'flame' | 'glow' | 'top', Item[]>`; index 0 of every list is free.
  - `type Look = [car, paint, smoke, flame, glow, top]` (indexes).
  - `cleanName(raw): string | null` — NFC, control and bidi characters out, inner spaces collapsed, 1–16 characters counted as graphemes, else `null`.
  - `loadProfile(store)`, `saveProfile(store, profile)`, `buy(profile, kind, index): 'ok' | 'poor' | 'owned'` (equips on success), `equip(profile, kind, index): boolean`, `reward(level, rank, field, online, finished): number`, `award(profile, mapId, coins, ms | null): { record: boolean }`.

- [ ] **Step 1: Write failing tests:** new profile has 500 coins and every index 0; buying takes the exact price once and refuses when short by 1; equipping something not owned is refused; first place pays more than second on every level, online pays 1.5 ×, not finishing pays 20; the cheapest paid car takes 4–8 good solo races, the dearest 40–90; Review Focus 4 (names) and 5 (invalid JSON, coins `-5`/`1e999`/`"9"`, unknown ids dropped, a throwing store falls back to memory).
- [ ] **Step 2–5:** FAIL → implement → PASS → commit.

### Task 5: Rooms on the server

**Files:** Create in `kira-2sspeed-service/`: `pom.xml`, `src/main/java/com/kira/speed/race/{Outbound,Look,Frames,Messages,Player,Room,Rooms}.java`; Test `race/{FramesTest,RoomsTest}.java`; Create `kira-2sspeed/docs/protocol.md`

**Interfaces:**
- Produces:
  - `interface Outbound { void send(Object message); void snapshot(byte[] frame); void close(String reason); }` — must not block.
  - `Rooms(LongSupplier clock, RandomGenerator random)`, single-threaded by contract: `Player connect(Outbound)`, `hello(p, name, look)`, `look(p, look)`, `quick(p)`, `create(p, map, laps)`, `join(p, code)`, `back(p, code, key)`, `leave(p)`, `choose(p, map, laps)`, `ready(p, on)`, `start(p)`, `loaded(p)`, `state(p, frame)`, `finish(p, ms)`, `disconnect(p)`, `tick()` every 50 ms.
  - Message records in `Messages`, field names exactly as `docs/protocol.md`.
  - State frame, little-endian, 36 bytes: `u8 kind=1, u8 flags, i8 steer, u8 0, f32 raceMs, x, y, z, vx, vz, yaw, progress`. Snapshot: `u8 kind=2, u8 count, u16 0`, then per car the same 36 bytes with `kind` replaced by the seat.

- [ ] **Step 1: Write failing tests** on a fake clock: all ready (≥ 2) starts loading; the host can start without them but not alone; nobody else can; only the host chooses, only in the lobby; GO comes when all have loaded or after 12 s, 4.5 s ahead; the first finish gives the rest 30 s, then the result ranks finishers by time and the rest by progress; a finish faster than 15 s per lap, more than 3 s off the server clock, or without the distance is ignored; a dropped racer returns with its key within 15 s, not after, not with another key; a leaving host hands over; an empty room disappears; quick play joins the fullest open lobby and never a private, full or racing room; the ninth player is refused; someone joining mid-race is in no snapshot or result; 3 min idle in the lobby leaves; a tick without new states sends nothing; Review Focus 4 on the server.
- [ ] **Step 2:** frames of a wrong size, with NaN or infinity, faster than 150 m/s, or whose progress runs faster than one lap per 15 s are dropped.
- [ ] **Step 3: Run** `mvn -q -Djava.version=21 test` (JDK 21 here, 25 in CI) → FAIL. **Step 4: Implement. Step 5: Run** → PASS. **Step 6: Commit.**

### Task 6: WebSocket service

**Files:** Create `SpeedApplication.java`, `ws/{SocketConfig,RaceSocket,Outbox}.java`, `src/main/resources/application.yml`, `Dockerfile`, `.dockerignore`; Test `ws/OutboxTest.java`, `ws/RaceSocketIT.java`; Modify `scripts/test_java_security.py` (add the Dockerfile to its list)

**Interfaces:**
- Consumes: `Rooms`, `Outbound`.
- Produces: `/ws`, `/actuator/health`; environment `SERVER_PORT` (8092), `ALLOWED_ORIGINS` (default `http://localhost:*,http://127.0.0.1:*,https://*.kira.id.vn`).

- [ ] **Step 1: Write failing tests:** a stalled connection gets text in order and only the newest snapshot; 256 unsent texts close it; over real sockets two clients create, join, ready, load, race, finish and both read the same result; a foreign `Origin` is refused; broken JSON, unknown `t` and an oversized frame do not disturb the other player.
- [ ] **Step 2: Run** `mvn -q -Djava.version=21 verify` → FAIL → implement → PASS. One scheduler thread runs every `Rooms` call; one virtual thread per connection writes. No `permessage-deflate`.
- [ ] **Step 3: Commit.**

### Task 7: Client networking

**Files:** Create `src/net/{frames,online,remote}.ts`; Test `src/net/{frames,online,remote}.test.ts`

**Interfaces:**
- Produces: `encodeState(view, car, raceMs, flags)`, `readSnapshot(buffer, visit)`; `class Online` (`connect(name, look)`, `quick/create/join/leave/choose/ready/start/loaded/sendState/finish`, `now()` server time, `on(event, fn)`, injected `WebSocket` factory and timers); `class RemoteCar { receive(...); step(dt, raceMs, track) }`.

- [ ] **Step 1: Write failing tests:** a frame survives a round trip and matches the bytes used by `FramesTest` in Java (same hex literal in both); the clock offset comes from the fastest of the last 8 pings; a dropped socket retries after 0.5, 1, 2, 4 s and sends `back` with room and key; leaving on purpose does not retry; a remote car on a circle at 40 m/s with 100 ms delay and 20 Hz updates is drawn within 0.6 m of the truth; after 300 ms without news it stops being extrapolated.
- [ ] **Step 2–4:** FAIL → implement → PASS → commit.

### Task 8: World, cars and effects

**Files:** Create `src/view/{stage,world,scenery,kit,car-model,effects,chase,minimap,garage}.ts`; Test `src/view/world.test.ts`

**Interfaces:**
- Produces: `class Stage` (renderer, quality level, resize, `render()`), `buildWorld(def, track, quality): World { group, sky, update(t), dispose() }`, `buildCar(look): CarView`, `Effects` (smoke, skid marks, flames, glow, speed lines), `ChaseCamera.update(dt, car)`, `Minimap`, `Garage`.

- [ ] **Step 1: Write failing tests** (geometry only, no WebGL): no scenery vertex between 0.3 and 6 m above the road is inside the driving corridor on any map; terrain never rises above the road surface; triangles per map ≤ 350k in total; `dispose()` frees every geometry and material it made.
- [ ] **Step 2: Implement**, then look at every map from the chase camera at four places and every car from three sides, and fix what looks wrong.
- [ ] **Step 3: Commit.**

### Task 9: Playable solo game

**Files:** Create `src/{main,input,loop,sound,game}.ts`, `src/ui/{dom,hud,menu,shop,lobby,result,settings}.ts`, `src/styles.css`; Test `src/{input,loop}.test.ts`

**Interfaces:**
- Produces: `class Keys { input: Input; attach(target); releaseAll() }`; `class Loop { frame(nowMs) }` with a 120 Hz step, at most 0.1 s of simulation per frame, and an interpolation factor.

- [ ] **Step 1: Write failing tests:** Review Focus 1 and 2; opposite arrows cancel, the last pressed wins; `F5` is only swallowed inside a room; `Backspace` in a text field still deletes.
- [ ] **Step 2: Implement** screens (name → menu → map → race → result, shop, settings, help), HUD, touch controls, synthesized sound.
- [ ] **Step 3: Verify in a browser:** name entry, a full solo race driven by the test driver, coins paid, a car bought and shown, reload keeps it; phone portrait and landscape layouts.
- [ ] **Step 4: Commit.**

### Task 10: Online in the UI

**Files:** Modify `src/{main,game}.ts`, `src/ui/{lobby,result}.ts`; Create `e2e/online.mjs`

- [ ] **Step 1:** lobby, link `#/phong/<code>`, countdown on the shared clock, remote cars, reconnect notice, result, back to the room.
- [ ] **Step 2: Verify** with two browsers against the real service: join by link, ready, race, each sees the other move, same result on both, a dropped socket comes back mid-race, a refused join explains itself.
- [ ] **Step 3: Commit.**

### Task 11: Performance

**Files:** Modify `src/view/stage.ts`; Create `src/view/quality.ts`; Test `src/view/quality.test.ts`

- [ ] **Step 1: Write failing tests:** three slow 1 s windows drop one level, two do not; hidden time and frames over 500 ms do not count; it never steps up; a pinned level never changes.
- [ ] **Step 2: Measure** the budgets of Global Constraints on every map with 8 cars and fix what is over.
- [ ] **Step 3: Commit.**

### Task 12: Ship

**Files:** Create `kira-2sspeed/{AGENTS.override.md,README.md,docker-compose.vps.yml,docs/deployment.md}`, `kira-2sspeed-ui/{Dockerfile,nginx.conf,.dockerignore}`, `.github/workflows/deploy-kira-2sspeed.yml`; Modify `CLAUDE.md`, `.claude/launch.json`

- [ ] **Step 1:** same shape as `kira-memory`: tests on every PR, deploy to the VPS on `master` only, first install creates `~/kira-2sspeed` by itself (no secrets needed), memory caps on both containers.
- [ ] **Step 2: Verify:** `python3 -m unittest discover -s scripts -p test_java_security.py`; the built app behind the real `nginx.conf` with its CSP loads, plays and connects.
- [ ] **Step 3: Commit.**

## Final verification

- `cd kira-2sspeed/kira-2sspeed-ui && npm test && npm run typecheck && npm run build` → all pass.
- `cd kira-2sspeed/kira-2sspeed-service && mvn -q -Djava.version=21 verify` → pass.
- Two-browser race once more on the production build.
- Diff touches only the files named above.
