# kira-2sspeed streets redesign: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Race on ten famous streets of Saigon and Hanoi with six realistic vehicles and a man or a woman driving, reached through room → map → dance → race.

**Architecture:** `kira-2sspeed/art` (Python with Blender as a library) makes every model, picture and light map once; the files are committed and the game only shows them. The room page is fed by one pure class, `Party`, whether the room is online or not. Rules of driving stay where they were, in `src/sim`.

**Tech Stack:** as before, plus `bpy` 5.3, NumPy, SciPy, OpenCV and Embree for `art/`, which neither CI nor the server runs.

**Spec:** `docs/superpowers/specs/2026-12-24-kira-2sspeed-streets-design.md`

## Global constraints

- Vehicles are our own designs: no brand names, badges or shapes that stand for a real make. Shops are invented.
- Nothing downloaded goes into the game. MakeHuman's base body (CC0) and OFL sign fonts are used while building only.
- A look has seven numbers, `[car, paint, smoke, flame, glow, wear, who]`; the save key is `kira-2sspeed:v2`.
- Maps are wire format 0–9; `-1` is "left to chance", accepted in `create` and `choose`, sent back in `room`, never in `load`.
- Budgets with eight vehicles: see `kira-2sspeed/AGENTS.override.md`.
- One branch, one pull request. The owner approved merging and deploying once tests and CI are green.

## Review focus

1. **The host disappears while choosing a street**: nobody else is sent off, the next player becomes host.
   `RoomsTest.losingTheHostDoesNotStartTheRace`.
2. **A malformed `map` from a client** must not be taken for "left to chance". `RaceSocketIT.nonsenseDoesNotDisturbAnyone`.
3. **Old saves** from the first day (five cars, five maps) must not break the page: new key, checked on load.
   `shop/profile.test.ts`.
4. **A street that does not arrive** shows a message and leads back to the room, not to a black screen. `e2e/solo.mjs`.
5. **Slow phones**: the dance goes on until the street is there; online the others wait 25 s at most.
   `RoomsTest.goDoesNotWaitForeverForASlowDevice`.

---

### Task 1: Rules

**Files:** `src/sim/{track,maps,race,car}.ts`, `src/shop/{catalog,profile}.ts`, `src/input.ts`; service `Rooms.MAPS`, look of seven.

**Produces:** `gridSpot(i)` one row 2.7 m apart; `City = 'sg' | 'hn'`; road width along the lap; `Input.turn` (analogue wheel);
`Car.girth`.

- [x] Tests first: all eight share one progress value and have room beside each other; every map closes, never touches itself
  and can be lapped by the test driver; full lock on the wheel turns like a held key.
- [x] Implement until `npx vitest run src/sim src/shop src/input.test.ts` passes.

### Task 2: Vehicles, drivers, bystanders

**Files:** `art/{shape,palette,scooters,cars,people,pack,build_vehicles}.py`, `src/art/unpack.ts`, `src/view/vehicle.ts`

**Produces:** `src/art/vehicles/<model>.{hi,lo}.bin` with meshes `body`, `glass`, `nam`, `nu`, `shade`; per corner: material, moving
part, occlusion.

- [x] `src/art/unpack.test.ts`: every file unpacks, normals have length one, wheels touch the road, both drivers are there.
- [x] Look at every vehicle from six sides, with every paint and jacket.

### Task 3: Ten streets

**Files:** `art/{facades,signs,atlas,landmarks,relief,props,trees,sky,plans,denoise,street,cutouts}.py`,
`src/art/load.ts`, `src/view/{street,materials,air}.ts`

**Produces:** the files of a street listed in the spec; `buildStreet(art, track, detail, sharp, smooth): Street`.

- [x] `src/art/unpack.test.ts`: every map has its files, laid out along its own road.
- [x] Look at every street at the start line, in a bend and at its landmark, on a wide and on a tall screen.

### Task 4: Race screen

**Files:** `src/ui/{wheel,hud,touch}.ts`, `src/view/{minimap,chase,fleet,shadow,effects}.ts`, `src/game.ts`

- [x] `ui/touch.test.ts`: how far the thumb is from the middle decides how much the wheel turns.
- [x] The wheel follows the front wheels; the map shows road, start line, the others, and the player as an arrow.

### Task 5: Menu, room, map, dance

**Files:** `src/party.ts`, `src/ui/{app,menu,room,parts}.ts`, `src/main.ts`, `src/view/{crew,garage}.ts`, `src/art/motion.ts`,
`src/sound.ts`, `art/dancers.py`; service `Room`, `Rooms`, `RaceSocket`

**Produces:** `new Party(random, now).view(me, room, slot, now): PartyView`; `drawMap(random, before)`; `Crew.set/update`;
`Garage.gather(members | null)`, `Garage.dance(on)`; `Sound.dance(on)`.

- [x] `party.test.ts`: computer drivers fill the seats, get ready one by one, leave when a person comes; the host can go on when
  all are ready; a random map is never the one before.
- [x] `RoomsTest`: only the host starts; `-1` is drawn when the race loads, the same for everyone, never twice in a row.

### Task 6: Whole game

- [x] `npm test && npm run build`, `mvn -q verify`.
- [x] `e2e/solo.mjs`: name → menu → shop → room → map → dance → race → result → room.
- [x] `e2e/online.mjs`: invitation link, waiting for the guest, choice of the host, dance on both screens, dropped line, same
  result on both sides.
- [x] Draw calls, triangles and main-thread time on all ten streets.
- [x] Production build behind the real `nginx.conf`: no blocked file, no console error.
