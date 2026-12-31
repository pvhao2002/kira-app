# kira-tts on the servers

| Machine | Runs | Readers |
|---|---|---|
| kira-24gb | server, nginx for https://tts.kira.id.vn, worker | 3 |
| Kira VPS | worker | 3 |
| kira-app | worker | 1 |

Images are built on each machine, so each gets its own CPU type. The worker image holds the model (about 600 MB) at fixed
revisions and never downloads anything when it starts.

## First time

1. DNS `tts` to kira-24gb, Proxied. On Hugging Face: a private dataset, and a token that can write to that dataset only.
2. Copy this module to `~/kira-tts` on each machine, without `.venv` and `*.env`.
3. kira-24gb: write `deploy/server.env` (what goes in it is at the top of `compose.server.yml`), `chmod 600`, then in `deploy/`:
   `docker compose -f compose.server.yml up -d --build`
4. kira-24gb: `nginx.conf` to `/etc/nginx/sites-available/tts`, link it into `sites-enabled`, `nginx -t`, reload.
5. Each machine: write `deploy/worker.env`, `chmod 600`, then
   `docker compose --env-file worker.env -f compose.worker.yml up -d --build`; on kira-24gb add `-f compose.worker.local.yml`.

## Once: from the password box of nginx to the login page

In this order; with nginx first, the page is open to everyone.

1. kira-24gb: add `PAGE_PASSWORD='...'` to `~/kira-tts/deploy/server.env`. Without it the deploy stops and changes nothing.
2. Push to `master`. Until step 3 the browser asks for both passwords.
3. When https://tts.kira.id.vn shows the login page: `nginx.conf` to `/etc/nginx/sites-available/tts`, `nginx -t`, reload, then
   delete `/etc/nginx/tts-page.htpasswd`.

From then on never go back by hand to a version without `src/kira_tts/login.py`, or put the password box back first.

## Later

- **New code**: a push to `master` that touches `kira-tts/` runs the tests and puts it on kira-24gb
  (`.github/workflows/deploy-kira-tts.yml`, `deploy.sh`). A version that does not build or start is undone; the one before stays in
  `~/kira-tts.previous`. Not shipped: `*.env` and nginx (copy `nginx.conf` by hand, step 4).
- **New worker code**: the run warns when it changed. Then, on Kira VPS and kira-app, copy the module again and run step 5. Until
  then they keep working only if the calls under `/worker/` did not change, so change those in two steps: server first.
- A segment being read while its worker restarts is read again after two minutes.
- **Stop one machine**: `docker stop kira-tts-worker`. The others go on.
- **Take a machine's access away**: remove its key from `WORKER_KEYS` and run the server's `up -d` again.
- **New page password**: change `PAGE_PASSWORD`, `up -d`. Every browser has to sign in again.
- **New Hugging Face token**: change `HF_TOKEN`, `up -d`, then press Thử lại on the page for jobs that failed.
- **Raise `vieneu`**: read the comment in `load_voice()` first, make `voices.json` and the samples again
  (`python -m kira_tts.worker --samples <folder>` in the worker image), listen, and update all machines together.
- **Backup**: finished audio and its text are on Hugging Face. The volume `kira-tts_data` holds the list of jobs and what is not
  pushed yet; losing it loses the list, not the audio.
