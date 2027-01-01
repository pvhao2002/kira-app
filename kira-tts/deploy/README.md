# kira-tts on the servers

| Machine | Runs | Readers | Painter |
|---|---|---|---|
| kira-24gb | server, nginx for https://tts.kira.id.vn, worker, painter | 3 | q8 |
| Kira VPS | worker, painter | 3 | q4 |
| kira-app | worker, painter | 1 | q8 |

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

## Once per machine: the painter

The page Tạo ảnh works without painters, but its pictures wait. A painter needs `worker.env` from step 5 above. The first build
downloads the model (13.5 GB, or 10 GB with q4) and compiles the engine; have 30 GB of free disk. Start with kira-24gb and paint
one picture before going on.

1. Kira VPS and kira-app: get the new code, which leaves `worker.env` alone:
   `cd ~ && curl -fsSL https://github.com/pvhao2002/kira-app/archive/refs/heads/master.tar.gz | tar xz --strip-components=1 kira-app-master/kira-tts`
2. Kira VPS only, because it has less free memory: add the line `QUANT=q4` to `~/kira-tts/deploy/worker.env`.
3. In `~/kira-tts/deploy`: `docker compose --env-file worker.env -f compose.painter.yml up -d --build`; on kira-24gb add
   `-f compose.worker.local.yml`.
4. `docker logs -f kira-tts-painter` says `ready`, and with every picture how long it took.

A painter only gets the CPU time that nothing else wants, but it does take memory. On Kira VPS look at kira-bank while it paints
(`free -h`, `docker stats`); if it gets slow, `docker stop kira-tts-painter` there and leave pictures to the other two.

The model is Qwen-Image-2.1-Turbo under the Qwen Research License: research and trying out only, nothing commercial.

## Later

- **New code**: a push to `master` that touches `kira-tts/` runs the tests and puts it on kira-24gb
  (`.github/workflows/deploy-kira-tts.yml`, `deploy.sh`). A version that does not build or start is undone; the one before stays in
  `~/kira-tts.previous`. Not shipped: `*.env` and nginx (copy `nginx.conf` by hand, step 4).
- **New worker code**: the run warns when it changed. Then, on Kira VPS and kira-app, copy the module again and run step 5. Until
  then they keep working only if the calls under `/worker/` did not change, so change those in two steps: server first.
- **The owner's voices** (button Thêm giọng) are short recordings in the volume `kira-tts_data`, under `voices/`. They are not on
  Hugging Face, so losing the volume loses them. Only workers that know `clips=1` get jobs in such a voice.
- **Videos** are put together in the server, with at most two cores and 2 GB. Photos and clips wait in the volume, under `uploads/` (a day at most)
  and `jobs/`, until the video is on Hugging Face. With less than 3 GB of free disk the page takes no more files.
- A segment being read while its worker restarts is read again after two minutes.
- **New painter code**: the run warns when it changed. The painter is never updated by the run, also not on kira-24gb: do the steps
  for the painter again when it has nothing to paint. The model is not downloaded again.
- A picture whose painter restarts begins again, on any machine, after ten minutes.
- **Stop one machine**: `docker stop kira-tts-worker`, or `kira-tts-painter`. The others go on.
- **Take a machine's access away**: remove its key from `WORKER_KEYS` and run the server's `up -d` again.
- **New page password**: change `PAGE_PASSWORD`, `up -d`. Every browser has to sign in again.
- **New Hugging Face token**: change `HF_TOKEN`, `up -d`, then press Thử lại on the page for jobs that failed.
- **Raise `vieneu`**: read the comment in `load_voice()` first, make `voices.json` and the samples again
  (`python -m kira_tts.worker --samples <folder>` in the worker image), listen, and update all machines together.
- **Backup**: finished audio, pictures and videos with their text are on Hugging Face. The volume `kira-tts_data` holds
  the lists, the small pictures, the owner's voices and what is not pushed yet; losing it loses those, not what was finished.
