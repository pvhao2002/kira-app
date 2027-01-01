# kira-2sspeed — module rules

Scope: `kira-2sspeed/` only. A Vietnamese 3D racing game for the browser: drift, N2O, twenty-two roads from Saigon and Hanoi
to Hà Giang and Đà Lạt, scooters and cars, a shop, computer drivers, online rooms for up to 8, cups of three to five races, six ways to play, rain, rides (passenger or driver), challenges by link, tasks of the day and a table of the week. No account: the player types a name.

- `kira-2sspeed-service` — Java 25, Spring Boot 3.5 WebSocket (port 8092). `race` holds the rooms and the race clock
  and knows neither Spring nor Jackson; `ws` connects it to sockets. Rooms are in memory. `store` keeps runs, the table of
  the week and the numbers of the day as files in `DATA_DIR`; `web` hands them out over HTTP. No database, no secrets, one
  instance.
- `kira-2sspeed-ui` — Vite + TypeScript (strict) + three.js, plain DOM/CSS. `sim` physics, tracks, computer drivers;
  `net` socket client, HTTP calls, runs written down and driven again (`ghost.ts`); `shop` catalog, save and tasks of the day; `art` the files the game loads and their readers; `view` everything 3D;
  `play` the rules of each way to play and what comes on top (rain, Tết);
  `ui` pages; `party.ts` who is in the room, online or not; `road.ts` a street one can be on, `game.ts` a race there, `ride.ts` a ride and `afoot.ts` a walk;
  `main.ts` ties it together.
- `art` — Python and Blender scripts that make every vehicle, person, street and picture in `kira-2sspeed-ui/src/art`.
  Nothing there runs on the server or in CI. `art/README.md` says how to rebuild a file.
- Contract between them: `docs/protocol.md`. Change `race/Messages.java`, `race/Frames.java`, `src/net/online.ts`,
  `src/net/rides.ts`, `src/net/frames.ts` and that file together; the same goes for `web/Api.java`, `store/Run.java` and `src/net/api.ts`.

## Rules
- Frame rate comes before looks. Budgets with 8 vehicles, measured on every street at "Vừa" (what a phone starts with):
  ≤ 150 draw calls and ≤ 450k triangles at the start line, where all eight stand in view; ≤ 90 and ≤ 300k for the median
  of a lap; ≤ 2 ms of main-thread work per frame; ≤ 1.5 MB per street, ≤ 2.6 MB for a road of five kilometres. No shadow
  maps, no post-processing: light is baked by `art/street.py`. What is far away has a version of its own (`far:` in the
  kit, `shade` of a vehicle).
- A room of eight people: ≤ 15 draw calls and ≤ 105k triangles; ≤ 330 KB per person on foot, and only the one who is asked for is
  waited for. Everybody of one sex shares model and pictures; name and look set skin, hair, clothes and height, on foot
  and on the road alike (`view/taste.ts`).
- `src/sim` and `src/net/frames.ts` import neither three.js nor the DOM. Nothing is allocated on purpose in code that
  runs every frame (`sim` steps, `view` updates, `Hud.update`).
- Each player simulates only their own vehicle; the server relays states and decides who finished when. Never make the
  own vehicle wait for the network.
- The order of `CARS`, every list in `ITEMS` (`shop/catalog.ts`), `KINDS`, `MAPS`, the boxes' `ITEMS` (`sim/items.ts`), `EMOTES`,
  `PLACES`, `PHASES` and `Counts.THINGS` is wire format and save format: append, never reorder or remove. `MODES` go by their id. A new map also goes into `race/Streets.java` and needs its files (a plan like those in `art/routes.py`, `art/mountains.py`, `art/langdaihoc.py` and `art/ba_son.py`, `art/street.py`, `e2e/photos.mjs`, once more with `PREVIEW=1`).
- The twelve maps after the first ten follow real roads: order of the bends, what stands on the left and on the right, water,
  bridges (`docs/superpowers/specs/2026-12-25-kira-2sspeed-roads-design.md` `2026-12-30-kira-2sspeed-more-roads-design.md`, `2026-12-31-kira-2sspeed-lang-dai-hoc-design.md` and `2026-12-31-kira-2sspeed-ben-thanh-ba-son-design.md` at the
  repo root say how each was scaled). They were measured in map data © OpenStreetMap contributors (ODbL): keep that credit in README.md, `art/README.md` and the
  settings page.
- Maps 11, 12, 17, 18, 19 and 21 have two ends (`open`): one run, never laps, walls at both ends. A loop long enough for a whole race
  (`laps: 1`: 10, 15, 16, 20) counts one lap when it is drawn by lot. Both rules stand on both sides: `lapsOn` in `sim/maps.ts`,
  `Rooms`, which reads `Streets`.
- `stands` of a plan put vendors side by side at a given place; the build tells which ones found no room.
- Hills, cliffs, valleys and rivers of a map are `hills` of its plan (`art/hills.py`); the game draws them with `view/hills.ts`.
  Mountains keep clear of the road and of the landmarks by themselves; look at both sides of the road after moving one.
- What is painted on a stretch of road is `lines` of the map (`two`, `one`, `fast`, `pass`, `bare`); `view/roadmarks.ts` lays
  crossings, arrows, drains and patches from that, and `art/layout.py` opens side streets and puts up traffic lights
  where it lays a crossing: after touching either, run `art/tracks.ts` and `art/street.py` for every map whose crossings
  moved.
- After changing the road of a map in `sim/maps.ts`, run `art/tracks.ts` and `art/street.py <id>` again: houses, light and
  road belong together. `src/art/unpack.test.ts` checks that every file is there and whole.
- Every way to play is one entry of `MODES` (`sim/modes.ts`) and one `Play` (`src/play`); `Game` knows none of them by name.
  Records, medals, challenges and the table of the week are for `race` in dry weather only; drift points and the rush hour have tables of their own (`board`).
  Those with `room` are listed in `Rooms.MODES`, too. In a room the service is the referee of a knockout and of a hunt (`Hunt` for the computer's races, `Room.hunt`/`Frames.reaches` for rooms: same numbers); items are only passed on,
  and everybody judges whether their own vehicle is hit.
- The short trials (`TRIALS` in `sim/trials.ts`, mode `trial`, page `ui/trials.ts`) are no entry of `MODES`: they have their own page and
  never touch records, tables or the service. Ids are kept in saves: append, never rename. A trial lasts a minute at most, and
  `trials.test.ts` lets a simulated driver earn a star in each; whoever changes the handling looks at the goals again.
- The rush hour: `sim/traffic.ts` says where everybody is at any moment of a race from that moment alone (no steps, no chance), which is
  why a film can show it again; keep it so. The order of `STREAM` goes with the names in `play/rush.ts` and the models of `art/traffic.py`.
  Whoever changes what a near miss is worth looks at `Run.RUSH_METRE` of the service, too.
- A cup (`sim/cup.ts`, `Rooms`) is a row of races with points; in a room only the server counts them and draws the streets.
- The clip (`src/clip`) is made after the race from what was recorded, on the device of the player, and leaves it only when they send it.
- Rides (`docs/superpowers/specs/2026-12-31-kira-2sspeed-goi-xe-design.md`): `Dispatch` brings real people together, the computer takes the other part when
  nobody is there. For real people both places are on one map. Fares and stars are play money that nobody checks.
- A driver goes from street to street without a question (owner's wish): `roadGates` (`sim/gates.ts`) puts an arch over the left lane at every gate
  people walk through, clear of the stops at the kerb; whoever drives through it is on the other street at the same speed, with the keys
  still down (`Keys.resume`). `sim/errands.ts` finds what the computer's passengers and meals want, over at most two gates, never by plane. With
  somebody on board only the gate they need is open, as wide as the road. What a job has been through goes along as `Arrival` (`ride.ts`).
- The own fastest plain run over a distance is kept in the browser (`shop/runs.ts`) and drives along see-through when racing alone (`RaceSetup.past`). It is
  no entrant: no place, no name, no bump, and hidden within 5 m of the player.
- What a player has done is counted in `Profile.stats`; titles (`TITLES`, `shop/deeds.ts`) and stamps pay once. Ids of titles are kept in saves: never rename one.
- The horn is a flag of the car state, so the service need not know it; its tones go by the model (`HORNS`, `sound.ts`). The views are `VIEWS` (`view/chase.ts`).
- A game pad (`src/pad.ts`) presses the same key codes as everybody else; in the menus it sends arrows to `roam`. Something new on a key needs a place there, too.
- On foot ("Nhập vai", `docs/superpowers/specs/2026-12-30-kira-2sspeed-nhap-vai-design.md`): `Afoot` is a third kind of `Road`. `sim/solid.ts` reads from the
  file of a street what stands in the way, `sim/foot.ts` walks, `sim/passers.ts` are the others on the pavement, `sim/regulars.ts` those
  who always stand at one place. What only this mode loads: `streets/<id>.near.*` (ground floors three times as sharp), `streets/kit.near.bin`,
  `people/street.*`, `people/still.*`, `people/<who>.walk.bin`. Its extras in shared code (`buildStreet`, `houses`, `solids`, `personMaterial`,
  `hills`, `ground`, `Traffic`; `view/grass.ts`) are off unless asked for: a race must not pay for them. After `art/street.py <id>` run `art/near.py <id>`, too. Budget as
  for a race: ≤ 450k triangles at "Vừa".
- The gates between the streets on foot (`sim/gates.ts`): `WAYS` lists every pair once, by map and name of the place, at most one gate for a place.
  Every map has to be reachable: a new one needs at least one line there. The tests walk in and out of every gate on the real streets.
- Voices (`net/voice.ts`, `ui/talk.ts`, `ws/Relay`): browsers that talk learn each other's IP address, so only in rooms with a code, never among strangers
  (`open`) or in rides, and only with somebody who has turned it on. The microphone is never opened without a tap or `V`, and is let go with the room.
  Nothing of a voice goes through or stays on our host, and nothing (TURN on the VPS, for one) may tell players its address. Never log `signal`, `ice` or the key.
- Two ways do without the room (owner's wish): "Đua ngay", straight into a race on a short street, and "Gọi xe".
- The way through the game is the owner's: menu (Đua ngay | Hôm nay | Đua | Nhập vai | Gọi xe | Shopping) → driver, one of eleven → room, wait until all are ready → a
  street or a random one → dance of at least 5 s while it loads → race. A random map is `-1` on the wire (`RANDOM`); only the
  server draws it online. Who comes by a link chooses a driver first, too. The street of the day and a challenge go from the
  driver straight to the race.
- Alex, Elena, Khoa, Akari, Vy, Mia, Na, Lily, Thu, Ruby and Yuki are `look.who` 0 to 10 (append only, `WHO` in `art/load.ts` in the same order): portrait (`e2e/portraits.mjs`), model, name in the shop and stats are always one person (`shop/drivers.ts`).
  Stats are what the bars show, 75 is the vehicle as it is; they reach the car only through `specOf`, never `sim/car.ts`, and
  computer drivers have none. `src/shop/drivers.test.ts` drives all of them over every street: nobody may be the better one.
  They come out of the models in `glb` (`art/guests.py`, CC BY 4.0), and so do the regulars of the streets (`art/still.py`): their authors stay named in README.md and on the settings page.
  The models of the last seven came without bones, in one pose: `art/whole.py` gives each its own skeleton (`art/rig.py`), stands it up and mends what the pose had hidden, `art/graft.py` makes the light model. Body, clothes and hair stay the author's.
  Only the people a race or a page shows are fetched; ahead of a race only the player's own.
- Computer drivers: `sim/form.ts` spreads the seven of a race around one skill and moves the player's own (`profile.form`, "Vừa sức") after a
  plain race; `Bot` waits a little for a player far behind and hurries after one far ahead. `form.test.ts` drives rows of races with three
  kinds of players: each has to win some, and somebody has to be near most of the time. Run it with `SHOW=1` after touching any of that.
  A race once more on the same street (`again`) skips the dance.
- All eight start side by side on one line (`gridSpot`). Vehicles differ by a few percent only. After touching physics, a
  map or a vehicle, `npm test` must still show the test driver lapping every map and drifting being worth it on the two
  hardest ones.
- The drift follows ZingSpeed (owner's wish, `Car.turn`): the keys set the angle of the car, the angle turns the way it goes, a moment
  later. ⇧ throws the tail out; let go, the car slides on with the arrow held, eases out without it, and is pulled straight by the
  opposite arrow or by `W`. One flick right after the small boost is good for a second one, never a third. A tap must not throw the car
  across the road, and weaving on a straight must not beat driving straight on by more than a few percent.
- Player names are cleaned on both sides (`cleanName`, `Names`) and reach the page only as text: build DOM with `h()`
  from `src/ui/dom.ts`, never `innerHTML`.
- Keys: arrows, `Shift` drift, `Ctrl` or `Space` N2O or the item, `W` the small boost once `Shift` is let go (owner's wish), `1`–`8` faces, `V` microphone, `R` reset, `F5` ready in a room, `Backspace` back (`Enter` and
  `Backspace` answer an offer while driving passengers). `A S D` stay
  free in a race; on foot they walk, `E` talks, `F` waves, `G` dances, `M` lists the places. `Ctrl + W` closes the tab and cannot be stopped, so `Keys` has the browser ask first while Ctrl is held in a race. All of it lives in `src/input.ts`; touch buttons press the same key codes, the
  wheel on the screen is `Keys.steer`.
- On a touch screen the throttle holds itself from before the green light, so nobody gets the start boost for nothing (owner's rule).
- What a thumb presses in a race takes `touchstart` at once (`atOnce` in `ui/touch.ts`) and on a tablet stays 44 pixels off the left edge: an iPad holds
  touches there back, waiting for a swipe to the page before. The player can move the steering (`ui/hands.ts`, `--in` and `--up` in the styles): what stands
  above or beside it has to count these in, and its glass and what is drawn stay around one middle.
- On a phone the game is wide and takes the whole screen (owner's rule). While the phone is held upright `src/screen.ts`
  turns `#screen`, so nothing may measure the window: sizes are `display.width` / `height`, places go through `display.at`
  and `display.box`, CSS uses `cqw` / `cqh` and `@container screen`. A page with a text field is `upright`. Thumbs steer,
  drift, fire N2O and brake; the throttle and the mini boost come by themselves (`Game.thumbs`).
- `settings.take` has a driver take every offer at once, with hardly a pause between two (owner's wish). It never answers for somebody who has not touched a key for
  `GONE` seconds (`src/ride.ts`): the passenger may be another player, who would wait for a vehicle that never comes.
- On a tablet people steer with a finger on each button, and the system may take the glass without a `pointerup`: nothing on the
  screen may wait for a finger to lift before it hears the next one. An iPad never gets `requestFullscreen` (`canTakeScreen`):
  there Safari takes quick thumbs for typing and covers the game with a warning.
- While a text field has the keyboard on a wide screen, `#screen` ends where the keyboard begins (`Display.fit`), and dialogs
  follow with `--from` and `cqh`. The page never zooms (owner's wish): `src/zoom.ts`, `touch-action` on every element, and text
  fields of at least 16px.
- Vehicles are our own designs. No badge, name, mascot or shape that stands for a real make, in the game or in its texts.
  Shop signs are invented (`art/signs.py`), and so is what is written on hotels, towers and buses; names of places are real.
  No real shop, no real person: photos may suggest a haircut or a jacket, never a face.
- People beside the road are pictures from three sides (`art/folk.py`, `art/crowd.py`, `view/crowd.ts`). Their number in
  `PEOPLE` is written into the file of every street: append, never reorder.
- Nothing downloaded goes into the game: no models, photos, textures, fonts from a CDN, music, cookies or analytics.
  The one count there is (`store/Counts`, asked for by the owner) is our own and knows days and numbers, never who.
  Outside sources are used while building only, and `art/README.md` lists all of them: the MakeHuman base body (CC0),
  sign fonts (OFL), the map data named above. One exception, asked for by the owner: the drivers and the regulars, made from models by
  others under CC BY 4.0. The look of the interface is Vietnamese road furniture (guide
  signs, plates, kilometre stones, traffic light), but for the driver page and the driver's frame in the race: dark
  garage, neon (owner's wish).
- Nothing from ZingSpeed but the mechanics and the key bindings: no names, art, maps, music or logos.
- Coins, vehicles and records live in the browser (`localStorage`, key `kira-2sspeed:v2`) and can be edited there; that
  was accepted. Nothing of value may depend on them.
  The table of the week can be forged by whoever tries hard; nothing is paid for it.
- Nobody waits for what could have come earlier: `art/ahead.ts` fetches the files of the next race while the player is in the
  menus. A page that leads to one street says so with `Screen.street`; a race alone on a random street is drawn beforehand.
  Nothing is fetched ahead during a race or for people who save data.
- A ghost is an `Entrant` of its own kind: see-through (`GHOST` in `vehicleMaterial`), nobody bumps into it, and its time is the
  one of its run. After changing the road of a map, old runs on it are refused by their `road`: that is meant.
- Rooms run on one thread (`GameLoop`). `Outbound` must never block, and a slow client must never delay the others.

## Verify
- UI: `cd kira-2sspeed/kira-2sspeed-ui && npm test && npm run build`
- Service: `cd kira-2sspeed/kira-2sspeed-service && mvn -q verify` (JDK 25; with 21 add `-Djava.version=21`)
- After changes to pages, driving, art or online play, look at them: run the service (`mvn spring-boot:run`) and
  `npm run dev` (launch config `kira-2sspeed`, port 4212), then `e2e/solo.mjs`, `e2e/phone.mjs`, `e2e/tablet.mjs`, `e2e/keys.mjs` (menus with the keyboard only), `e2e/online.mjs`, `e2e/challenge.mjs`, `e2e/daily.mjs`, `e2e/ride.mjs`, `e2e/walk.mjs`, `e2e/served.mjs` (after `npm run build`: the build with the headers of `nginx.conf`, which the dev server does not send),
  `e2e/modes.mjs` (weight of every way to play), `e2e/trials.mjs`, `e2e/rush.mjs`, `e2e/cup.mjs`, `e2e/cup.mjs room`, `e2e/clip.mjs`, `e2e/hands.mjs`, `e2e/pad.mjs`, `e2e/rounds.mjs` (a driver over several streets), `e2e/self.mjs`, `e2e/views.mjs`, `e2e/record.mjs`, `e2e/voice.mjs` and `e2e/rooms.mjs knock|items|team|hunt` (see `e2e/lib.mjs`). `phone.mjs` draws two whole races and takes minutes without a graphics card.
- Touching a Dockerfile: `python3 -m unittest discover -s scripts -p test_java_security.py` from the repo root.
- Touching `deploy/` (the site on the server's nginx, which other apps share): `python3 -m unittest discover -s
  kira-2sspeed/deploy -p 'test_*.py'` from the repo root. Needs nginx.
