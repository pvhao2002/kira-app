# kira-tts — module rules

Scope: `kira-tts/` only. A page for one owner: paste Vietnamese text, get an MP3 in a private Hugging Face dataset. Python 3.12.
Design: `docs/superpowers/specs/2026-12-30-kira-tts-design.md` at the repo root.

- `store.py` holds every rule about jobs, segments and leases, and is the only module with SQL. `app.py` is HTTP only.
  `publisher.py` is the only thread that joins, pushes and deletes. `worker.py` keeps nothing and never needs the server's code.
- `login.py` holds the login. `Gate` in `app.py` closes every address that is not in `OPEN` or under `/worker/`; keep it that way.
- The server must not import `vieneu`; only `hub.py` sees the Hugging Face token.
- Worker API changes touch `app.py` and `worker.py` together. Workers are updated one machine at a time, so an old worker must keep
  working with a new server.
- `vieneu` and both model revisions are pinned and must be the same on all machines, or segments of one text sound different.
- Never log text, titles, passwords, keys or tokens. `static/app.js` sets values as text only.
- `voices.json` and `static/voices/*.mp3` belong to the pinned `vieneu` version.

## Verification

`uv run pytest -q` in this directory (about ten seconds, no model, no network). For the page: `uv run python tests/demo.py`, then
http://127.0.0.1:8095 (password `mat-khau-thu`). Do not build the images or deploy unless asked; `deploy/README.md` says how.
