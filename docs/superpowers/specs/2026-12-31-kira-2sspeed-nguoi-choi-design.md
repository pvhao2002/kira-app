# kira-2sspeed: reasons to bring a friend and to come back

Asked for by the owner on 2026-12-30: the five features proposed that day and the anonymous counter, the challenge first,
"cứ làm trước rồi improve sau". No accounts, no payment, no chat, no new maps in this round.

## 1. Challenge by link
- Every race records the own vehicle ten times a second. After a finished race of at most ten minutes the result page offers
  **Thách bạn bè**: the run goes to the service, which answers with an id, and a sign hands out
  `https://speed.kira.id.vn/thach-dau/<id>`.
- The link shows who asks, the street with its picture, the time and the vehicle. **Nhận lời** → name if there is none →
  driver → race of two: the player and a see-through vehicle that repeats the run. Nobody bumps into it. The result says who
  was faster and by how much; from there one can answer with an own challenge.
- A run holds: map, laps, time, name, look, length of the road when it was driven, path. When the road was rebuilt since then,
  the challenge says so instead of driving through houses.
- Chat apps do not run scripts and never send what follows `#`, so the link is a real path. The service answers it with a small
  page of tags (title, text, picture of the street) and `vao.js`, which goes on to `/#/thach-dau/<id>`.
- Pictures: one JPEG of 1200 × 630 for each street and one for the game, made by `e2e/photos.mjs`, in `public/xem-truoc/`.

## 2. Picture to show off
The moment of the finish as the player saw it, with name, street, time, place and the address of the game, 1080 × 1080. Made
in the browser, shared or saved; nothing is uploaded.

## 3. Today
- One street a day, the same for everybody (day in Vietnam): coins count double there, once per finished race.
- Three tasks a day out of a list, the first one always "finish today's street". 150 coins each, 300 for all three.
- Days in a row with at least one task done: +50 coins for each day, at most 350.
- Kept in the browser with the coins. A page **Hôm nay**, reached from the menu and shown after a race that finished a task.

## 4. Best of the week
- For every street the 100 best times of the week (Monday 00:00 in Vietnam), usual number of laps only. A player's best run of
  the week is sent by itself after the race, with its path; the result page tells the place.
- Every row can be raced: it is a run like that of a challenge.
- A random number in the browser says which row is one's own; it never leaves the service again.
- The service checks what it can without driving the race itself: length of the path against the length of the street, speed
  between samples, start and time. A determined cheat can still forge a path. Nothing of value depends on the table.

## 5. First race
Four hints over the first race, one at a time, each until it is done: drive, drift (before a bend), N2O (when a bottle is
full), small boost. Thumbs get their own words. Finished or not, they are gone after the second race.

## 6. Counting
Numbers per day, nothing about anyone: new browsers, visits, visits on a later day, first finished race, finished races, challenges
sent and accepted. No cookie, no id, no address. `counts.csv` next to the runs; `docs/deployment.md` says how to read it.

## Where it is kept
A volume `/data` of the service: `runs/<id>.json` (gone 30 days after they were last opened, 4000 at most), `top.json`,
`counts.csv`. No database. HTTP next to the socket: `/api/runs`, `/api/top`, `/api/count`, `/thach-dau/<id>`; the nginx of the page
passes them on and slows down whoever posts more than once a second.

## Rejected
- The run inside the link: 20 KB does not fit. The run over the socket: its frames are capped at 64 bytes for good reason.
- A picture drawn by the service with name and time: needs fonts and image code in the container; name and time are in the title.
- Computer drivers in a challenge: two vehicles are easier to follow, and it runs on any phone.
