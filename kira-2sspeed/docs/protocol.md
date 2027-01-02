# kira-2sspeed protocol

One WebSocket, `GET /ws`, for playing together, and a few HTTP calls, described at the end. Text frames are JSON objects with a type in `t`; binary frames carry car states. The service
(`race/Messages.java`, `race/Frames.java`), the client (`src/net/online.ts`, `src/net/rides.ts`, `src/net/frames.ts`) and this file change
together.

Seats (`slot`) are 0–7 and stay the same while a player is in the room. Times are milliseconds. `look` is seven indexes
into the shop catalog: `[car, paint, smoke, flame, glow, wear, who]`, each 0–63. `map` is an index into `src/sim/maps.ts`
(0–21; adding a map means adding it to `race/Streets.java`, which `src/sim/maps.test.ts` compares), or −1 in `create`, `choose` and `room` when the host leaves it to chance:
the service draws one when the race loads, never the same twice in a row.

A map with a start and a finish of its own is driven once, whatever `laps` was asked for, and so is a loop as long as a
whole race when it was drawn: `laps` in `load` and `result` is what counts. The rule stands on both sides, `Rooms.laps`
and `lapsOn` in `src/sim/maps.ts`.

## Client → server

| `t` | Fields | Effect |
|---|---|---|
| `hello` | `name`, `look` | Must come first. The name is cleaned; an unusable one is answered with `err` `name` |
| `look` | `look` | New look, shown to the room. Ignored while racing |
| `quick` | | Joins the fullest open room that is waiting, or opens a new one |
| `create` | `map`, `laps`, `mode`, `rain`, `cup` | New private room; laps 1–5. `mode` is `race`, `knock`, `items`, `team` or `hunt` (`src/sim/modes.ts` with `room`), `race` when it is left out; `rain` a boolean; `cup` the number of races that are added up, 1 (when it is left out), 3, 4 or 5 |
| `join` | `room` | Joins by code, open or private |
| `back` | `room`, `key` | Takes the own seat again after a dropped connection |
| `leave` | | Leaves the room, also in the middle of a race |
| `choose` | `map`, `laps`, `mode`, `rain`, `cup` | Host only, in the lobby. Another `cup` than before drops the points so far |
| `ready` | `on` | In the lobby |
| `team` | `to` | In the lobby: over to team 0 (red) or 1 (blue). Whoever comes in joins the smaller one |
| `voice` | `on` | Talks with the others in a room that is not `open`, or not any more. Ends with the connection; say it again after `joined` |
| `signal` | `to`, `kind`, `sdp` | For the browser in seat `to`, if both talk: `kind` is `offer` or `answer`, `sdp` at most 6,000 characters. 14 at once, then one every two seconds; the rest is dropped |
| `emote` | `n` | Shows face 0–7 (`src/emotes.ts`) to everyone else in the room, once a second at most |
| `start` | | Host only, in the lobby, at least 2 players present |
| `loaded` | `race` | The map is built, ready for the countdown |
| `use` | `race`, `item`, `to`, `s`, `d` | In `items`: uses item 0–5 (`src/sim/items.ts`) at `s` metres along the lap and `d` to the right, against slot `to` or nobody (−1); every 0.5 s at most |
| `fin` | `race`, `ms` | Finished after `ms` of race time. Send a last state frame first |
| `ride-on` | `map`, `wheels` | Drives a vehicle with 2 or 4 wheels there and takes passengers. Leaves the room, if there is one |
| `ride-want` | `map`, `wheels`, `from`, `to` | Wants to be driven between two places of the map (indexes into `PLACES`, `src/sim/places.ts`). Leaves the room |
| `ride-take` | `id`, `yes` | The answer of a driver to an offer |
| `ride-step` | `n` | Driver only, one after the other: 1 stands at the pick-up, 2 drives off, 3 has arrived, 4 was left |
| `ride-say` | `n` | To the other one: a face 0–7, 8 faster, 9 slower; every 0.9 s at most |
| `ride-rate` | `stars` | Passenger only, once, after step 4: 1–5 |
| `ride-off` | | Neither drives nor waits any more, also in the middle of a ride |
| `ping` | `c` | Any number; answered with `pong` |

## Server → client

| `t` | Fields | Meaning |
|---|---|---|
| `joined` | `room`, `slot`, `key` | You have a seat. `key` is the secret for `back` |
| `room` | `code`, `open`, `map`, `laps`, `mode`, `rain`, `cup`, `leg`, `phase`, `host`, `seats` | Sent after every change. `phase` is `LOBBY`, `LOADING` or `RACING`; `host` is a slot; a seat is `{slot, name, look, ready, racing, away, points, voice, team}`. `leg` is how many races of the cup are done, `points` what somebody has in it |
| `load` | `race`, `map`, `laps`, `mode`, `rain`, `grid`, `it` | Build the map. `grid` lists the slots in starting order; `it` is the one who begins to catch the others in `hunt`, -1 in every other race. `race` numbers the races of a room |
| `go` | `race`, `startAt` | Everyone has loaded: GO is at `startAt` (server clock) |
| `fin` | `race`, `slot`, `ms`, `closeAt` | Someone finished. The race closes at `closeAt` (server clock) |
| `out` | `race`, `slot`, `ms` | In `knock`: this one is out since `ms`, also the receiver. Said once more to whoever comes back |
| `caught` | `race`, `slot`, `by`, `ms` | In `hunt`: `by` has caught `slot`, who catches too from now on, also to the receiver. Said once more to whoever comes back |
| `use` | `race`, `slot`, `item`, `to`, `s`, `d` | Somebody else uses an item |
| `result` | `race`, `map`, `laps`, `rows`, `cup` | Final order: `{slot, name, ms, progress, out, caught, catches}`, `ms` null when not finished, `caught` the race time at which they were (0 for the first one who catches, null for free). `cup` is null after a single race, otherwise `{leg, legs, table}` with a `{slot, name, points, won}` for everybody in the room, the best first |
| `ice` | `servers` | After `voice` with `on`, before the `room` that says so: what `RTCPeerConnection` takes as `iceServers` |
| `signal` | `from`, `kind`, `sdp` | From the browser in seat `from` |
| `emote` | `slot`, `n` | Somebody else shows a face |
| `ride-offer` | `id`, `name`, `look`, `from`, `to` | To a driver: somebody wants to be driven |
| `ride-gone` | `id` | That offer does not stand any more |
| `ride-ask` | | To a passenger: a driver is thinking about it |
| `ride-go` | `name`, `look`, `startAt` | The two are together; this is the other one. Their states count from `startAt` (server clock) |
| `ride-step`, `ride-say`, `ride-rate` | as above | From the other one |
| `ride-end` | | The other one has left before step 4 |
| `left` | `reason` | You are out of the room: `left`, `idle` |
| `err` | `code` | `name`, `not-found`, `full`, `gone` (seat or room lost), `alone` (needs 2 players), `crowded` (no more rooms) |
| `pong` | `c`, `s` | `s` is the server clock |

## Race flow

`LOBBY` → the host starts, with at least 2 players present; the pages offer that once everyone else is ready → `load` →
each client sends `loaded`, after a dance of 5 s → when all have, or after 25 s → `go`, 4.5 s ahead → state frames both
ways, 20 per second → the first `fin` gives the others 30 s → `result` → `LOBBY`.

A finish is ignored when it is faster than 15 s per lap, more than 3 s away from the server clock, or when the states
sent so far do not add up to the distance. A dropped racer has 15 s to come back; the seat itself is kept for 2 minutes.
A race that nobody finishes is over after 10 minutes, or after 4 minutes for every lap if that is longer.

### Cup

With `cup` 3, 4 or 5 the points of so many races are added up: 10, 8, 6, 5, 4, 3, 2, 1 for the places (`Room.POINTS`, `src/sim/cup.ts`), also
for whoever was taken out of a knockout, nothing for whoever did not get to the finish. Level on points, the last race decides. Between
two of them everybody is in the lobby, `map` is −1 again, and the host starts the next one, on another street or with other rules if they
like. Whoever comes in begins with nothing; when only one is left, the cup is over. After the last race `leg` and the points are back at 0.

### Knockout

The service is the referee, by the progress in the state frames. The marks lie evenly along the way, one for everyone but two
(`Room.cut`, `src/sim/knockout.ts`): when all but the last one have passed the next mark, that one is out. Whoever leaves the
race is out at once, and one mark less is left. Their states and their finish do not count any more, but they stay in the race
to watch it. The last two race for the finish.

In `hunt` it is the referee as well (`Room.hunt`, `Frames.reaches`, `src/sim/hunt.ts`): it carries the newest states of both on to the
same moment and looks whether they touch. Nobody is caught before 4.5 s, and whoever has just been caught cannot catch for 1.5 s.
Whoever catches has no finish. The race is over when everybody is home or caught; getting home is worth 5 points, every catch 2.

`team` is a plain race for the service, except that it does not let one team start alone: whoever came last goes over. The pages add up
the places themselves (`src/sim/teams.ts`).

### Items

The service only passes on who uses what. Every client keeps its own picture of what lies and flies about, and decides alone
whether its own vehicle is hit; what it shows of others being hit is for the eye. What a box holds is drawn by whoever opens it.

## Rides

`race/Dispatch.java`. Drivers and passengers wait in two lists, matched by map and number of wheels. A passenger is offered to the
driver who has waited longest. After a no, or 17 s without an answer (the driver sees 15), the next one is asked, and nobody
twice for the same order. During the ride the driver sends the same state frames as in a race, and the service passes them on to
the passenger as snapshots with one car in slot 0.

The service knows only real players. A passenger whom nobody has taken after 15 s sends `ride-off` and is driven by the computer on
their own machine; a driver whom nobody has called gets computer passengers there and is off the list while one is on board. The
same happens without a service, and when the other one leaves half-way. Fares and stars are play money between two browsers:
the service neither checks nor keeps them.

## Binary frames (little-endian)

State, client → server, 36 bytes:

| Offset | Type | Field |
|---|---|---|
| 0 | u8 | kind = 1 |
| 1 | u8 | flags: 1 drifting, 2 drifting to the left, 4 N2O, 8 boost, 16 in the air, 32 sounds the horn |
| 2 | i8 | steering, −100 (right) … 100 (left) |
| 3 | u8 | 0 |
| 4 | f32 | race time, ms since GO |
| 8, 12, 16 | f32 | x, y, z |
| 20, 24 | f32 | velocity x, z in m/s |
| 28 | f32 | yaw, radians |
| 32 | f32 | progress in laps; on a road with two ends 0 is its start line and 1 its finish |

Snapshot, server → client: `u8` kind = 2, `u8` number of cars, `u16` 0, then for each car the same 36 bytes with the
slot in place of the kind. It holds only cars that sent something since the last one.

A state is dropped when its size is wrong, a number is not finite or out of range (|x|, |z| ≤ 20 000, |y| ≤ 5 000,
speed ≤ 150 m/s), or progress grows faster than one lap per 15 s.

## Limits

Text frames up to 8 KB, binary up to 64 bytes, 60 messages per second with bursts of 120, 45 s of silence closes the
socket (send `ping`), 200 rooms.

## HTTP

`web/Api.java`, `web/Invite.java` and `src/net/api.ts`. Bodies are JSON, up to 100 KB. nginx lets one address send 60 posts
a minute, 30 of them at once, and answers the others with 429.

| Call | Body | Answer |
|---|---|---|
| `POST /api/runs` | a run | `{id}`, 8 letters and digits. 400 when it cannot come from a race |
| `GET /api/runs/{id}` | | the run, 404 when there is none (any more) |
| `POST /api/top`, header `X-Rider` | a run | `{rank}`: place of this rider in the table of the week, 0 for none |
| `GET /api/top/{map}`, header `X-Rider` if wanted | | `{week, rows}`: the Monday it began with, and up to 100 of `{name, look, ms, run, points, own}` |
| `POST /api/top/drift`, `GET /api/top/drift/{map}` | | the same for drift points, most first; `run` is empty there, since nobody races against points |
| `POST /api/top/rush`, `GET /api/top/rush/{map}` | | likewise for points in the rush hour. A run counts there wherever it ended |
| `POST /api/count/{thing}` | | 204. One more of `new`, `visit`, `back`, `first`, `race`, `challenge`, `accept` or `clip` today; others are ignored |
| `GET /thach-dau/{id}` | | a small page with the tags chat apps make a preview of. `public/vao.js` leads people on to `/#/thach-dau/{id}` |

A run is `{map, laps, ms, name, look, road, path, points}`: `points` are the drift points or those of the rush hour, left out for a race against the
clock; more than the drifts in the path can be worth (`src/sim/score.ts`), or more than anybody can squeeze past on that way (`src/sim/rush.ts`), are refused. `road` is the length of the road in centimetres when it was driven, since a
run on a road that was rebuilt later leads through houses. `path` is base64 of 12 bytes origin (`i32` x, y, z in cm), then 10
bytes for every tenth of a second, little-endian: `i16` x, y, z in cm since the last one, `i16` yaw × 10⁴, `u8` flags as in a
state, `i8` steering. It starts at GO and goes on for a moment after the finish.

The service refuses a run when the time and the path do not fit: faster than 15 s a lap, a path of another duration, less than
80 % of the way, more than 90 m/s on the whole or 40 m in one step. That stops nonsense, not somebody who is determined.

`X-Rider` is a random number the browser made for itself (24 letters and digits). It only tells whose row to replace, and no answer ever contains
one. Only runs with the usual number of laps get into the table. A run is deleted 30 days after it was last opened, and the
oldest goes when there are more than 4000.
