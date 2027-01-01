# Deployment

Production: `https://speed.kira.id.vn`, on the Oracle Ampere A1 VPS (arm64) shared with MatchMind and kira-memory.

Request path: Cloudflare (proxied, SSL mode Full (strict)) → host nginx, site `kira-2sspeed` (`deploy/nginx.conf`) →
`127.0.0.1:4212` (UI container) → `/ws`, `/api/` and `/thach-dau/` to the service.

Two containers, defined in `docker-compose.vps.yml` (compose project `kira-2sspeed`, built on the server from this
folder, in `~/kira-2sspeed`):

| Container | Build | Notes |
|---|---|---|
| `kira-2sspeed-ui` | `kira-2sspeed-ui/` | nginx: the game + proxy to the service. The only published port, on loopback (`127.0.0.1:${UI_PORT}`, default 4212). 96 MB |
| `kira-2sspeed-service` | `kira-2sspeed-service/` | Java 25, patched Corretto (checked by `scripts/check_java_image.py`). Not published. Volume `kira-2sspeed_data` on `/data`, no database. 512 MB |

## Pipeline
`.github/workflows/deploy-kira-2sspeed.yml`, on every push to `master` touching `kira-2sspeed/**`:
1. service `mvn verify`, UI unit tests and build, the nginx site on a real nginx, both images built once (nothing is
   pushed to a registry);
2. upload this folder to the VPS over SSH, swap it into `~/kira-2sspeed` (the old tree stays as
   `~/kira-2sspeed.bak-ci-<time>-<sha>`, the newest 3 are kept), `docker compose up -d --build`, wait for the health
   check, then probe the page and the socket;
3. `sudo deploy/nginx.sh` on the VPS: writes `/etc/nginx/sites-available/kira-2sspeed`, links it into `sites-enabled` and
   reloads nginx, only when the site changed. If `nginx -t` fails, the old site comes back and the deploy fails. Then
   probe the page and the socket again, now over TLS. A look at the public address only warns.

Pull requests run step 1 only. GitHub secrets, shared with MatchMind's deploy (environment `production`):
`MATCHMIND_VPS_HOST`, `MATCHMIND_VPS_USER`, `MATCHMIND_VPS_SSH_KEY`, `MATCHMIND_VPS_KNOWN_HOSTS`.

A deploy restarts the service: open rooms and running races end. Solo races do not notice.

## First install (once)
The pipeline does everything on the server, there is nothing to fill in. What it cannot do:

- Cloudflare DNS: `speed` → the VPS (`MATCHMIND_VPS_HOST`), proxied. WebSockets are on by default (Network → WebSockets).
- The Cloudflare origin certificate for `*.kira.id.vn` has to be in `/etc/ssl/cloudflare/`. The other apps use it too.

MatchMind's site is the `default_server` there, so a domain without a site of its own shows MatchMind.

## Environment (`~/kira-2sspeed/.env`, optional)
| Variable | Default | Notes |
|---|---|---|
| `ALLOWED_ORIGINS` | `https://*.kira.id.vn` | pages that may open the game socket; change it for another domain |
| `SITE_URL` | `https://speed.kira.id.vn` | address in the previews of links; change it for another domain |
| `UI_PORT` | `4212` | loopback port of the nginx container |
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN` | empty | a TURN key of Cloudflare Realtime, for voices in a room; see below |

### Voices
Voices go from browser to browser, never through this host: the service only passes on who calls whom. Without a TURN key that
works for most people; between some networks (often mobile data on both sides) no way is found, and the game says with whom it
could not connect. With a key Cloudflare carries those voices: dashboard → Realtime → TURN Server → create, then put both values into
`.env` and start the service again. Cloudflare charges by traffic above a free monthly amount. The service asks for passwords
that are good for a day; the key itself never leaves it. Do not run a TURN server on this host: players would see its address.

## Capacity
- One service instance only: rooms are in its memory. 200 rooms of 8 at most (`Rooms.MAX_ROOMS`); the next one is told
  that the server is full.
- In a full room every player receives about 7 KB/s and sends about 2 KB/s; the server sends about 55 KB/s per room.

## Operations
- Health: `docker inspect --format '{{.State.Health.Status}}' kira-2sspeed-kira-2sspeed-service-1`
  (`/actuator/health`; not reachable through nginx).
- Roll back: `cd ~ && mv kira-2sspeed kira-2sspeed.failed && mv kira-2sspeed.bak-ci-<…> kira-2sspeed`, then
  `cd kira-2sspeed && docker compose -f docker-compose.vps.yml up -d --build`.
- How many people play: `docker exec kira-2sspeed-kira-2sspeed-service-1 cat /data/counts.csv`. A line for each day in Vietnam:
  `new` browsers that came for the first time, `visit` browsers that came that day, `back` those of them that had been there
  before, `first` first races ever finished, `race` races finished, `challenge` links made, `accept` challenges raced.
  Numbers only: no address, name or browser is written down.
- `/data` also holds `runs/` (one file per run, 4000 at most: usually 100 MB, 300 MB if all of them were very long) and
  `top.json` (the table of this week). It outlives deploys and `docker compose down`, not `down -v`. Losing it costs the
  links and the week, so there is no backup; coins and cars are in the players' browsers.
- Take a name off the table: stop the service, delete the row from `top.json`, start it again.
