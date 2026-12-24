# kira-2sspeed — design

Date: 2026-12-24 · Status: approved by the owner in chat, with the server changed from Cloudflare to Java Spring Boot

## Intent

A browser racing game in the spirit of the Vietnamese 2000s kart racers the owner grew up with (ZingSpeed): type a
name, pick a car, drift, burn N2O, beat your friends. It is for the owner and friends, not a commercial product.

## Goals

- Playable in one step: no account, no install. The player types a name and is in the menu.
- 3D arcade racing with **drift**, **nitro (N2O)**, a mini boost after a clean drift and a perfect-start boost.
- Hotkeys follow ZingSpeed on PC: `↑ ↓ ← →` drive, `Shift` + `←/→` drift, `Ctrl` N2O, `R` reset the car, `F5` ready in
  a room, `Backspace` back. Touch controls on phones.
- **Five maps**, each with its own layout and look.
- **Solo** against bots and **online** rooms of up to 8: quick play, or a private room shared by link or code.
- **Shop**: racing earns coins; coins buy 8 cars and cosmetics (paint, drift smoke, N2O flame, underglow, roof item).
- **Smooth**: your own car never waits for the network, and graphics step down by themselves when the frame rate drops.

## Non-goals (v1)

- Accounts, server-side wallets, global leaderboards, chat, seasons, item-battle mode, car upgrades.
- Bots inside online rooms. Spectating with a free camera.
- Multiple server instances: rooms live in the memory of one process.

## Anti-goals

- Copying ZingSpeed: no names, art, maps, music or logos from it. Mechanics and key bindings only.
- A pretty scene that stutters. When looks and frame rate conflict, frame rate wins.
- Losing a race because of someone else's bad connection.

## Constraints

- Server: Java 25 / Spring Boot 3.5 on the shared ARM64 VPS, same shape as `kira-memory` (owner's choice).
- Client: Vite + TypeScript strict + three.js, plain DOM UI, as already decided for `kira-game`.
- Vietnamese UI. No third-party CDN, font host, cookie or analytics at runtime. Player names render as text only.
- No downloaded models or textures: cars and maps are built in code, so loading is fast and licences are not a question.
- Repo rules: verify only this module; never commit or push without the owner's yes (given for a branch plus PR).

## Approaches considered

- **A. Java Spring Boot WebSocket on the VPS** — *chosen by the owner.* Fits the owner's stack and the existing VPS
  pipeline. Cost: one more long-running service to operate, and one region.
- **B. Cloudflare Worker + a Durable Object per room** (as `kira-travel`) — recommended first for zero-ops hosting;
  the owner preferred Java.
- **C. 2D canvas** — lightest, but does not feel like ZingSpeed. Dropped.

## Design

### Layout

```
kira-2sspeed/
  AGENTS.override.md            module rules + verify commands
  README.md  docs/protocol.md  docs/deployment.md
  docker-compose.vps.yml
  kira-2sspeed-service/         Java: rooms, race clock, relay
  kira-2sspeed-ui/              Vite app; nginx serves it and proxies /ws
```

### Who decides what

- **The client drives its own car.** Physics runs in the browser, in equal steps of at most 1/120 s that end exactly at
  the frame, so steering has neither network nor interpolation delay and the frame rate does not decide a race. The
  server never simulates cars.
- **The server owns the room**: who is in, who is host, map and laps, when the race starts, finish order, when it ends.
- Other cars are drawn at their predicted present position (last state + velocity × age), corrected smoothly. At 20
  updates per second and 100 ms of delay the error stays well under half a metre, and what you see matches the result.
- Car contact is resolved by each client for its own car only.

### Race model

Speed plus travel direction, separate from where the nose points; the gap between them is the slip angle.

- Grip: the travel direction follows the nose almost at once.
- Drift: `Shift` with a direction kicks the nose out; the travel direction follows slowly, speed bleeds with slip, and
  the N2O gauge fills with slip × speed. A full gauge becomes a bottle; at most 2 are held.
- Leaving a real drift opens a half-second window: a fresh press of `↑` gives the **mini boost**. On touch it fires by
  itself, because touch holds the throttle for the player.
- **Perfect start**: a fresh press of `↑` around GO.
- N2O raises top speed by about a third for 2–3 s. Boost pads on the road give a short push.
- The road is always walled. Hitting a wall costs speed by angle and cancels the drift. `R` puts the car back on the
  centre line.
- Cars differ by a few percent only, so a better driver in the free car still beats a worse one in the best car.

### Maps

A map is data: a list of straights and arcs that closes into a loop, a height profile, a width, boost pads and a theme.
The builder makes the road, walls, terrain, scenery and minimap from it. Maps: **Phố Lồng Đèn** (old town at dusk, easy),
**Vịnh Đá Vôi** (limestone bay by day), **Đồi Cát Bay** (dunes with jumps), **Đèo Mây Trắng** (mountain hairpins),
**Đô Thị Neon** (night city, hardest).

### Online

- One WebSocket at `/ws`. Control messages are JSON; car states are 36-byte binary frames, 20 per second. The server
  merges a room's newest states into one frame per tick.
- Room phases: `LOBBY → LOADING → RACING → LOBBY`. A race starts when everyone is ready, or when the host starts it;
  at least 2 players. The countdown begins only after everyone has built the map (12 s at most).
- The first finisher starts a 30 s limit for the rest. Unfinished cars rank by distance.
- After a dropped connection the car keeps driving locally and the client reconnects by itself. It has 15 s to come back
  into the race; the seat in the room stays for 2 minutes, because sharing the link on a phone suspends the browser.
- Joining during a race waits in the room for the next one.
- One game-loop thread owns every room, so there are no locks. Each connection has its own writer that keeps only the
  newest unsent snapshot, so one slow player cannot delay anyone.
- Limits: 200 rooms, 8 seats, bounded message sizes and rate, 45 s silence closes a socket, allowed origins from
  configuration. Someone idle for 3 minutes in an open room while others wait has to leave; nobody else is hurried
  (30 minutes).

### Shop and save

Coins, owned items, the current look, best times and settings live in `localStorage` (`kira-2sspeed:profile`). The
owner accepted the limit: clearing the browser loses them, and someone at ease with dev tools can edit them. The server
only checks that a look uses known ids. If friends start cheating, move the wallet to the service.

### Performance budget

| | Budget |
|---|---|
| Download before the menu (gzip) | ≤ 350 KB including fonts |
| Draw calls in a race | ≤ 90 |
| Triangles in view | ≤ 180k |
| Main-thread work per frame, GPU excluded | ≤ 2 ms on a laptop |
| Allocation per frame in a race | none in simulation, drawing or HUD |

Automatic quality only steps down (`kira-game` §7.5): under 50 FPS for three 1-second windows drops one step, first
resolution, then effects and view distance. The player can pin a level.

### When things go wrong

- No WebGL2: a clear message instead of a black screen.
- `localStorage` blocked or corrupt: play with an in-memory profile.
- Server unreachable: solo still works; online says so and offers a retry.
- Window loses focus: every held key is released. A hidden tab pauses solo; online keeps the race clock.

## Testing

- UI (Vitest): maps close, never overlap at the same height and can be driven; physics rules; laps and ranking; shop
  arithmetic; frame encoding; reconnect logic.
- Service (JUnit): room rules on a fake clock, frame validation, slow-connection behaviour, and one Spring test with
  real WebSocket clients playing a whole race.
- In a real browser: a solo race and a two-player online race end to end, plus the performance budget.
- Not testable here: frame rate on real phones and laptops. The owner checks that.

## Left to the builder

File structure inside `src`, exact tuning numbers, prices, names of cars and items, visual details of each map.
