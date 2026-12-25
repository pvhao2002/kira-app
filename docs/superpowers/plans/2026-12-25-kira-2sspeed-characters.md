# kira-2sspeed characters: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the look of the two people of kira-2sspeed with action-game heroes: new faces, hair, clothes (tactical for him, a racing suit for her), stance and coloured edge light, on foot and on every vehicle.

**Architecture:** The pipeline stays: `art/` shapes the CC0 body, dresses it, bakes the detail onto a light model and writes `people/<who>.{bin,webp,relief.webp}`; the riders in `vehicles/*.bin` wear what that made. The game's shader gets one more material (`gear`) and two coloured lights from behind.

**Tech Stack:** Python 3.13 with `bpy` 5.3, NumPy, Embree, xatlas for `art/`; TypeScript and three.js for the game; vitest.

**Spec:** `docs/superpowers/specs/2026-12-25-kira-2sspeed-characters-design.md`

## Global constraints

- Per person: < 13,000 triangles, < 330 KB for the three files together, 20 joints, one draw call plus one for the shadow.
- Riders: no vehicle file gets more than 5 % larger; eight vehicles stay within 450k triangles at the start line.
- Nothing downloaded goes into the game. Faces are invented. No guns, holsters, emblems or brands.
- `KINDS`, `ITEMS`, `CARS` of the shop and every list in `view/taste.ts` keep their order; saves and the wire format do not change.
- No commit or push without the owner's word.

## Review focus

1. **Every jacket of the shop must show on both of them**, the leather one with its shine: at least a sixth of what is not
   skin or hair is dyed. Test in Task 2.
2. **Mirrored people**: every other one in a room moves the mirror image. Only the movement is mirrored, never the figure,
   or the badges on her suit would read backwards (found in Task 6; tests in `crew.test.ts`). The orange edge must stay on
   the same side of the screen: the light is worked out in view space. Test in Task 4.
3. **Eyes that close**: new lids still reach over the whole eye when they blink and when she winks. Test in Task 1 (exists).
4. **Hands and pouches**: gloves must not go through the vest while they dance. `clip` measures against the clothes that are worn and prints what is left; Task 3, test in `unpack.test.ts`.
5. **Slow phones** load half-size pictures and no fine shading; both must still look like themselves. Looked at in Task 6,
   which found cloth shining through down the middle of the faces: that line now lies on the edge of the picture (test in
   `unpack.test.ts`).

---

### Task 1: Faces and hair

**Files:** Modify `art/people.py` (`Human`), `art/face.py`, `art/hair.py`, `art/figures.py` (head part)

**Produces:** `Human(male, tall, slim, shape, fit=0.0, west=0.0)`: `fit` share of the strong body, `west` share of the second base
face; `BUILD[who]: dict` with those names; `hair.swept(skull, eyes, size)`, `hair.ponytail(skull, eyes, size)`.

- [ ] Look at both heads from the front, the side and between, unpainted, then painted, until they are good to look at.
- [ ] Hair: his free of the forehead, hers tied high with a fringe; no jagged edges against the skin.
- [ ] `npx vitest run src/art/unpack.test.ts -t lids` passes with the new files.
- [ ] Send the owner pictures from the game's shop page.

### Task 2: Clothes

**Files:** Create `art/paint.py` (what clothes look like, out of `figures.py`); modify `art/outfit.py`, `art/figures.py`,
`src/view/person.ts` (`KIND.GEAR = 9`), `src/view/vehicle.ts` (`dressOf`), `src/view/taste.ts` (`OWN`), `src/shop/catalog.ts` (first
item of `wear`); test `src/art/unpack.test.ts`, `src/view/person.test.ts`, `e2e/solo.mjs`

**Produces:** `outfit.dress(b)` (what falls: `trousers`, `jacket`) and `outfit.gear(b, worn)` (what is put on over it); paints that give
colour, height and, in a fourth column, the share that takes the dye; `figures.KINDS` ends with `'gear'`;
`dressOf(look): { color, helmet, leather }`.

- [ ] Test first: his kinds are skin, cloth, jacket, hair, eye, leather, metal, trousers, gear; hers skin, cloth, jacket, hair, eye,
      metal, lash, gear. Her suit covers everything but head, throat and fingers. Both wear their own colour until they buy one.
- [ ] Build the clothes, look at them from eight sides, in every jacket of the shop; `e2e/solo.mjs` sees the figure change its colour.
- [ ] `npx vitest run src/art src/view` passes. Send the owner pictures.

### Task 3: Stance

**Files:** Modify `art/dancers.py` (`STAND`, `idle`, `cool`, `poised`, `CLIPS`, `weights`)

- [ ] Rigid pieces (pouches, pads, buckle) move as one: every corner of such a piece has the same joints and shares.
- [ ] Both clips `idle` and `cool` new; `clip` keeps hands in front of the vest for both and prints 0 mm left.
- [ ] `npx vitest run src/art/unpack.test.ts` passes (feet on the ground, height).

### Task 4: Light and colours in the game

**Files:** Modify `src/view/person.ts`, `src/view/taste.ts`; test `src/view/person.test.ts`

**Produces:** `EDGE: Record<Who, readonly [left: number, right: number]>` in `person.ts`, set by `PersonUniforms.wear`.

- [ ] Test first: his edge light is warm on the left, hers cold on the right; both change with the person, not with the jacket.
- [ ] Shader: two lights from behind in view space; less light from the front.
- [ ] `taste.ts`: trousers and undershirts that go with black gear; `are no twins` still passes.

### Task 5: On the road

**Files:** Modify `art/people.py` (`idol` becomes `hero(who, ...)`, used by `rider` and `driver` for both), `art/palette.py` and
`src/view/vehicle.ts` if a material is missing; run `build_vehicles.py`

- [ ] Test first, in `src/art/unpack.test.ts`: both riders of every vehicle carry jacket, trousers and gear.
- [ ] Look at both on all six vehicles from behind (what the player sees), the side and the front.

### Task 6: Whole game and papers

- [ ] `npm test && npm run build`; `e2e/solo.mjs`, `e2e/phone.mjs`, `e2e/online.mjs`; pages at low and high quality.
- [ ] New pictures in `docs/images` (1280×720, the phone 1440×665, from the running game); `art/README.md` says what the files hold now.
- [ ] Review of the whole change, GitNexus `detect_changes`, then ask the owner about commit and push.
