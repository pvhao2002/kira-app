# kira-2sspeed roads: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (the owner
> did not ask for subagents). Steps use checkbox (`- [ ]`) syntax for tracking. State of the work and rulings:
> `2026-12-25-kira-2sspeed-roads-progress.md` beside this file.

**Goal:** Real-looking roads and people on every map of kira-2sspeed, and three new maps after real routes in Ho Chi Minh City.

**Architecture:** `sim` learns roads with two ends; the browser lays marks and wear on the asphalt itself; people become pictures from
several sides made by a new art script; the street generator learns long roads, viaducts, quarry lakes and more furniture; three
maps with their landmarks are added on top.

**Tech Stack:** TypeScript, three.js, vitest; Java 25, Spring Boot, JUnit; Python 3.13 with `bpy`, NumPy, Embree, OpenCV.

**Spec:** `docs/superpowers/specs/2026-12-25-kira-2sspeed-roads-design.md`

## Global constraints

- Rules of `kira-2sspeed/AGENTS.override.md` hold. Budgets at "Vừa" with 8 vehicles: ≤ 150 calls, ≤ 450k triangles at the start line,
  ≤ 90 and ≤ 300k for the median of a lap, ≤ 2 ms per frame. Streets: ≤ 1.5 MB, the three long ones ≤ 2.6 MB; crowd ≤ 700 KB.
- `MAPS` is wire format: append `ute` (10), `thu-duc` (11), `tan-son-nhat` (12); `Rooms.MAPS = 13`.
- No brands, no real shops, no real persons. Texts in the game are Vietnamese.
- Commit and push after every task, only to `claude/eloquent-volta-vug9h9`; before a commit
  `node .gitnexus/run.cjs detect-changes --scope all --repo kira-app`.

## Review focus

1. **Driving backwards over the start of a one-way road** or not braking behind the finish: the ends are walls, nobody leaves the
   road, progress stays below 0 / the time stays the one at the line. Tests in Task 1.
2. **A one-way map in a room set to 3 laps or drawn by lot:** one run for everybody, client and server agree, nobody waits for a
   lap that does not exist. Tests in Task 2 (both sides).
3. **Remote cars near the ends of a one-way road** must not jump to the other end. Test in Task 2.
4. **Weak phones:** people, marks on the road and long streets at detail 0 stay readable and inside the budget. `budget.mjs`, Task 9.
5. **Records and rewards** of one-way maps: best time is saved and compared, coins are paid for one run. Test in Task 2.

---

### Task 1: Roads with two ends in `sim`

**Files:** Modify `src/sim/track.ts`, `src/sim/car.ts`, `src/sim/bot.ts`, `src/sim/driver.testkit.ts`; tests `track.test.ts`, `car.test.ts`,
`race.test.ts`

**Produces:**
- `MapDef.open?: true`
- `Track.open: boolean`, `Track.start: number`, `Track.span: number`; constants `LEAD = 45`, `RUNOUT = 190`
- `sample(t: Track, i: number): number` – round the lap, or held at the ends
- `metres(t: Track, s: number): number` – the same for metres
- `Spot.over: number` – metres beyond an end of the road, negative before its first sample, 0 on it
- `Car.place(s, d)` and `Bot.place(s, d)` count from the start line

- [ ] Tests: an open path is walked from its first token, `length` is the sum of its pieces within 1 %, first and last heading differ by
      the sum of its bends; `*` in it is an error; `start` 45, `span = length − 235`; `locate` before and behind the ends gives
      `s` 0 / `length` and `over`; heights and widths do not wrap; a car placed at −5 has progress `−5 / span`; reversing for 20 s
      behind the start stays on the road; full throttle past the finish stays on the road; a computer driver finishes and stands
      still before the end; loops give bit for bit the same numbers as before (sum over all ten tracks, recorded first).
- [ ] Watch them fail, implement, all of `npx vitest run src/sim` green.
- [ ] Commit.

### Task 2: One-way roads in the game and in rooms

**Files:** Modify `src/game.ts`, `src/main.ts`, `src/net/remote.ts`, `src/view/minimap.ts`, `src/view/street.ts`, `src/view/materials.ts`,
`src/ui/{menu,room,hud,result}.ts`, `src/sim/maps.ts`; service `Rooms.java`, `Room.java`; `docs/protocol.md`; tests beside them

**Produces:**
- `lapsOn(map: number, laps: number, drawn?: boolean): number` in `src/sim/maps.ts`; `Rooms.laps(int map, int laps, boolean drawn)`
- `courseText(map: number, laps: number): string` in `src/sim/maps.ts`: "2 vòng" or "một chặng, 5,0 km"
- shader: `uEnds: vec2` start and finish line in metres along the road

- [ ] Tests: `lapsOn(open, 3) = 1`, `lapsOn(loop, 3) = 3`, long loop drawn by lot = 1; remote car near both ends; service: a room with a one-way
      map loads with 1 lap, a drawn one, too; a finish after one run counts.
- [ ] Implement; try it with a one-way map made for the test in the running game (`window.kira`).
- [ ] Commit.

### Task 3: The road itself

**Files:** Modify `src/view/materials.ts` (`ground`), `art/street.py` (`ground_tile`); create `art/marks.py` → `src/art/streets/marks.webp`,
`src/view/marks.ts`, test `src/view/marks.test.ts`

**Produces:** `roadMarks(track: Track, seed: number, night: boolean): Mark[]` with `Mark { s, d, w, l, turn, cell, wear }`, placed the same on
every machine; `buildMarks(...)`: one mesh.

- [ ] Tests: marks stay on the road, none on the start grid, stop lines and arrows before crossings, the same for the same map.
- [ ] Asphalt with wheel tracks, patches, seams, gutter with grates, manholes, kerb with joints, terrazzo with a yellow guide strip for the
      blind, tree wells. Look at it on Nguyễn Huệ, Hàng Đào, Thanh Niên by day and Bùi Viện at night.
- [ ] Commit.

### Task 4: People

**Files:** Create `art/crowd.py` → `src/art/streets/crowd.webp`; `src/view/crowd.ts`; modify `art/people.py`, `src/view/street.ts`, `src/art/load.ts`,
`src/art/unpack.test.ts`

**Produces:** a picture of `COLS × ROWS` cells, `head`: per person first cell, sides, poses, height, what it does (`watch`, `clap`, `wave`,
`film`, `sit`); `crowd(a, picture, night)`: material that picks side and pose; people turn towards the eye only as far as the sides
they were taken from.

- [ ] About 18 persons: students, office workers, áo dài, vendor with nón lá, shipper without a brand, tourists, elders, children, a guard;
      faces, hair, real clothes (T-shirt, shirt, dress, jeans, shorts, sandals).
- [ ] Look at them beside the road at 8, 15 and 40 m, from all sides, by day and at night.
- [ ] Commit.

### Task 5: Furniture, long roads and the ten streets again

**Files:** Modify `art/props.py`, `art/street.py`, `art/plans.py`, `art/pack.py`, `src/view/street.ts`, `src/art/unpack.test.ts`

**Produces:** kit pieces traffic light, street sign, direction gantry, bus stop, parked car, taxi, van and bus, banner, flag, food cart, tree
well; `street.py` with `open`, rows of the light picture by plan, larger land and water, viaduct, more kinds of sides.

- [ ] Rebuild the ten streets, look at each, budgets.
- [ ] Commit.

### Tasks 6–8: The maps `ute`, `thu-duc`, `tan-son-nhat`

**Files:** Modify `src/sim/maps.ts`, `art/plans.py`, `art/landmarks.py` (or `art/places.py` for the new ones), service `Rooms.MAPS`; create
`src/art/streets/<id>.*`, `src/art/maps/<id>.webp`

For each: path from the table in the spec, looked at beside the real shape; landmarks; sides; people; `street.py <id>`; drive it; compare with
the table row by row; budgets; `npm test` (test driver, both drivers); commit.

### Tasks 10–12: The maps `thai-van-lung`, `tran-duy-hung`, `ho-tay`

**Files:** Modify `src/sim/maps.ts`, `src/view/roadmarks.ts` (a U-turn gets its crossing before it swings out), `art/routes.py`, `art/layout.py`,
`art/signs.py`, `art/fonts.py`, service `Rooms.MAPS = 16`, `Rooms.LONG`; create `art/japan.py`, `art/hanoi.py`, `src/art/streets/<id>.*`,
`src/art/maps/<id>.webp`

As Tasks 6–8, with the table "Three more" in the spec. They are done before Task 9, which then covers sixteen maps.

### Task 9: Checks and papers

- [ ] `npm test && npm run build`, `mvn -q verify`, `e2e/solo.mjs`, `phone.mjs`, `online.mjs`, budgets on 16 maps.
- [ ] `AGENTS.override.md`, `README.md` with pictures, `art/README.md`, `docs/protocol.md`, credit for the map data.
- [ ] Self-review of the whole branch (no subagents: say so); progress log to "TRẠNG THÁI: XONG"; commit, push.
