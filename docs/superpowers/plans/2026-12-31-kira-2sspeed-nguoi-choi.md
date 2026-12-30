# Players bring players: implementation plan

> Executed inline in one session (superpowers:executing-plans), test first. The owner waived approval stops ("không dừng lại để hỏi").

**Spec:** `docs/superpowers/specs/2026-12-31-kira-2sspeed-nguoi-choi-design.md`

**Constraints:** `kira-2sspeed/AGENTS.override.md`. Service and page change together with `docs/protocol.md`. GitNexus rates `Game`,
`Fleet` and `resultPage` CRITICAL: every race passes through them, so all 21 maps are lapped and all e2e scripts run after each task.

- [ ] **1. Run and ghost** `src/sim/ghost.ts`: `Recorder.note(pose, raceMs)`, `.path(): Uint8Array`; `Ghost implements Pose` with
  `step(raceMs)`, `over`. 12 bytes origin (int32 cm x, y, z), then 10 bytes per 100 ms (int16 cm dx dy dz, int16 yaw ×10⁴, flags, steer).
  Tests: a driven lap comes back within 5 cm, progress never falls, a broken path is refused.
- [ ] **2. Service** `race/Streets`, `store/{Run,Runs,Tops,Counts}`, `web/{Api,Invite}`. Tests: refuses nonsense, ids cannot leave the
  folder, old runs go, one row per rider and week, page escapes names, IT over HTTP.
- [ ] **3. Race against a ghost** `Entrant.kind 'ghost'`, no bumping, see-through (`GHOST` in `vehicleMaterial`), `net/api.ts`,
  `ui/challenge.ts`, `main.ts` link handling, result page, nginx, compose volume, preview pictures, e2e/challenge.mjs.
- [ ] **4. Picture to show off** `ui/brag.ts`.
- [ ] **5. Today** `shop/daily.ts` (pure, tested), `ui/today.ts`.
- [ ] **6. Best of the week** `ui/top.ts`.
- [ ] **7. First race** `ui/coach.ts` (pure logic, tested) in `Hud`.
- [ ] **8. Counting** `api.count`.
- [ ] **9.** README, rules, protocol, deployment, pictures, budgets, everything checked.
