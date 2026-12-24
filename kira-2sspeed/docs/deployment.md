# Deployment

Production: `https://speed.kira.id.vn`, on the Oracle Ampere A1 VPS (arm64) shared with MatchMind and kira-memory.

Request path: Cloudflare (proxied, SSL mode Full (strict)) → host nginx vhost `speed.kira.id.vn` → `127.0.0.1:4212` (UI
container) → `/ws` to the service.

Two containers, defined in `docker-compose.vps.yml` (compose project `kira-2sspeed`, built on the server from this
folder, in `~/kira-2sspeed`):

| Container | Build | Notes |
|---|---|---|
| `kira-2sspeed-ui` | `kira-2sspeed-ui/` | nginx: the game + proxy of `/ws`. The only published port, on loopback (`127.0.0.1:${UI_PORT}`, default 4212). 96 MB |
| `kira-2sspeed-service` | `kira-2sspeed-service/` | Java 25, patched Corretto (checked by `scripts/check_java_image.py`). Not published. No volume, no database. 512 MB |

## Pipeline
`.github/workflows/deploy-kira-2sspeed.yml`, on every push to `master` touching `kira-2sspeed/**`:
1. service `mvn verify`, UI unit tests and build, both images built once (nothing is pushed to a registry);
2. upload this folder to the VPS over SSH, swap it into `~/kira-2sspeed` (the old tree stays as
   `~/kira-2sspeed.bak-ci-<time>-<sha>`, the newest 3 are kept), `docker compose up -d --build`, wait for the health
   check, then probe the page and the socket.

Pull requests run step 1 only. GitHub secrets, shared with MatchMind's deploy (environment `production`):
`MATCHMIND_VPS_HOST`, `MATCHMIND_VPS_USER`, `MATCHMIND_VPS_SSH_KEY`, `MATCHMIND_VPS_KNOWN_HOSTS`.

A deploy restarts the service: open rooms and running races end. Solo races do not notice.

## First install (once)
The first pipeline run creates `~/kira-2sspeed` and starts both containers; there is nothing to fill in. To make the
game reachable:

1. Cloudflare DNS: `speed` → the VPS, proxied. WebSockets are on by default (Network → WebSockets).
2. Host nginx: `/etc/nginx/sites-available/kira-2sspeed`, symlinked into `sites-enabled`:

   ```nginx
   server {
     listen 80;
     server_name speed.kira.id.vn;
     return 301 https://$host$request_uri;
   }

   server {
     listen 443 ssl;
     server_name speed.kira.id.vn;
     ssl_certificate /etc/ssl/cloudflare/kira.id.vn.pem;
     ssl_certificate_key /etc/ssl/cloudflare/kira.id.vn.key;

     location / {
       proxy_pass http://127.0.0.1:4212;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection $speed_connection;
       proxy_read_timeout 60s;
     }
   }

   map $http_upgrade $speed_connection {
     default upgrade;
     '' '';
   }
   ```

   Back up `/etc/nginx` and run `sudo nginx -t` before `sudo systemctl reload nginx`. No security headers there: the UI
   container sets them. MatchMind's vhost is the `default_server`, so without this vhost the domain shows MatchMind.

## Environment (`~/kira-2sspeed/.env`, optional)
| Variable | Default | Notes |
|---|---|---|
| `ALLOWED_ORIGINS` | `https://*.kira.id.vn` | pages that may open the game socket; change it for another domain |
| `UI_PORT` | `4212` | loopback port of the nginx container |

## Capacity
- One service instance only: rooms are in its memory. 200 rooms of 8 at most (`Rooms.MAX_ROOMS`); the next one is told
  that the server is full.
- In a full room every player receives about 7 KB/s and sends about 2 KB/s; the server sends about 55 KB/s per room.

## Operations
- Health: `docker inspect --format '{{.State.Health.Status}}' kira-2sspeed-kira-2sspeed-service-1`
  (`/actuator/health`; not reachable through nginx).
- Roll back: `cd ~ && mv kira-2sspeed kira-2sspeed.failed && mv kira-2sspeed.bak-ci-<…> kira-2sspeed`, then
  `cd kira-2sspeed && docker compose -f docker-compose.vps.yml up -d --build`.
- Nothing needs a backup: coins and cars are in the players' browsers.
