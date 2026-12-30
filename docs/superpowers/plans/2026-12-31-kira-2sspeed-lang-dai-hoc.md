# Làng Đại học Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. The log beside this file says how far it is.

**Goal:** map 20 of kira-2sspeed, the university village with its students and street vendors.

**Architecture:** path in `sim/maps.ts`; plan and own things in `art/langdaihoc.py`; vendors in `art/vendors.py`; people in `art/crowd.py`; built by `street.py lang-dai-hoc`.

**Spec:** `docs/superpowers/specs/2026-12-31-kira-2sspeed-lang-dai-hoc-design.md`

## Global Constraints

- `kira-2sspeed/AGENTS.override.md`: budgets, append only, invented shops, OSM credit, nothing downloaded in the game.
- Texts Vietnamese. Commit and push only to `claude/eloquent-volta-vug9h9`.

## Review Focus

- The old streets must look the same with the larger picture of the crowd (cells of old people keep their numbers).
- Carts must not stand in the road, in each other, in a gate or in water. Check: `claim` refuses them; the count placed is printed.
- Budgets on Tạ Quang Bửu and at the start line, where most vendors stand.

### Task 1: road and rules
- [x] Tests in `maps.test.ts` first, then `MAPS[20]`.
- [ ] `RoomsTest` first, then `Rooms.MAPS = 21`, `LONG` + 20; `docs/protocol.md`.

### Task 2: vendors (`art/vendors.py`)
- [ ] One function per cart, 300 to 900 triangles, looking along +y; picture of all of them; repair.
- [ ] `stands` of a plan: `(place, side, metres from the kerb, [kinds])` placed before the furniture, a vendor behind and buyers before each; self check for overlaps.

### Task 3: people
- [ ] Eight people with two poses; `DOWN = 11`; `crowd.ts` takes width and height of the picture; `unpack.test.ts` covers the table; photograph all, compare an old street.

### Task 4: landmarks and plan of the street
- [ ] Pictures of each front; plan with left, right, parts, marks, free; quick build; look along the whole lap; repair; full build.

### Task 5: the rest
- [ ] Texts that count roads, photo of the stone, picture for README, budgets, all checks, log to XONG, schedule off.
