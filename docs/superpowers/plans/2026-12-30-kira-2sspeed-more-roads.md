# Four more roads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. The log beside this file says how far it is.

**Goal:** maps 16 to 19 of kira-2sspeed, with real hills.

**Architecture:** paths and heights in `sim/maps.ts`; `art/hills.py` shapes land around a road and `street.py` stores it as meshes `hill:*`; `view/hills.ts` draws them.

**Tech Stack:** TypeScript, three.js, vitest; Python 3.13, Blender `bpy`, scipy/embree; Java 25.

**Spec:** `docs/superpowers/specs/2026-12-30-kira-2sspeed-more-roads-design.md`

## Global Constraints

- `kira-2sspeed/AGENTS.override.md`: budgets, append only, invented shops, OSM credit, nothing downloaded in the game.
- Texts Vietnamese. No model names in files. Commit and push only to `claude/eloquent-volta-vug9h9`; no pull request.

## Review Focus

- A car on a hairpin must not be placed on the other leg (`locate` with height). Test: `track.test.ts` runs for every map.
- Trees, rocks or houses floating over or sunk in a slope. Check: `hills.py` self test of `level` against the mesh.
- Land poking through the road or the pavement. Same self test.
- Maps without hills must come out byte for byte as before. Check: rebuild one old street and compare.
- An old service with new maps in a room: the range check answers with an error, as today.

### Task 1: the four roads in the sim

Files: `src/sim/maps.ts`, `src/sim/maps.test.ts`, `src/shop/drivers.test.ts` (runs by itself).

- [ ] Tests first: `MAPS` 20 long; open = `[11, 12, 17, 18, 19]`; laps 1 = `[10, 11, 12, 15, 16, 17, 18, 19]`; long = `[10, 11, 12, 16, 17, 18, 19]`; Prenn climbs over 230 m. See them fail.
- [ ] Paths, widths, heights, pads, lines. `npm test` passes for them (length 4800–5600 m, slope ≤ 12 % here).

### Task 2: hills

Files: create `art/hills.py`, `src/view/hills.ts`; change `layout.py` (`level`, `above`), `street.py` (`ground`, light, meshes, head), `sky.py` (`ranges`), `view/land.ts` (`roadStrips` ends behind the pavement, no far plane, pools), `view/street.ts`, `view/materials.ts`, `art/load.ts` (`hills`, `pools`).

Interfaces: `Hills(road, kinds, sides, plan, room, pave)`; `.level(side, q, d) -> float`; `.height(p) -> array`; `.meshes(rays, sun) -> {name: mesh}`; mesh data columns r, g, b, rock, terrace, sun, sky; uv = metres along, metres across.

- [ ] `view/land.test.ts`: with `hills` the strips end behind the pavement; pools lie at their height. Fail, then pass.
- [ ] `python hills.py` checks itself: surface under road and pavement, `level` on the mesh within 5 cm.
- [ ] An old street rebuilds byte for byte.

### Task 3 to 6: đèo Prenn, Hà Giang, Chứa Chan, UIT

Files: `art/routes.py`, `art/hagiang.py`, `art/dalat.py`, `art/dongnai.py`, `places.py`, `trees.py` (pine), `cutouts.py` (guard rail, stone fence).
Each: plan entry, own things, `tracks.ts`, `street.py <id>`, look along the whole road in the game, repair, commit.

### Task 7: the rest

`Rooms.MAPS = 20`, `ONE_WAY` + 17, 18, 19, `LONG` + 16 (tests first), `docs/protocol.md`, texts that count roads, stones of the picker (`e2e/photos.mjs`), pictures of README, budgets of the four, all checks, log to XONG, schedule off.
