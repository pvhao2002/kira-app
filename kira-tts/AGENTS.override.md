# kira-tts — module rules

Scope: `kira-tts/` only. Three pages for one owner: paste Vietnamese text and get an MP3, describe a picture and get a PNG, or give
photos, clips and a script and get an MP4, in a private Hugging Face dataset. Python 3.12, ffmpeg. Designs: `docs/superpowers/specs/*-kira-tts-*.md`
at the repo root.

- `store.py` holds every rule about jobs, segments and leases, `pictures.py` those about pictures, `videos.py` those about videos; only these three have SQL.
  `app.py` is HTTP only. `publisher.py` has the two threads: one joins, pushes and deletes, the other puts videos together (`video.py`, ffmpeg). `worker.py` and `painter.py` keep nothing
  and never need the server's code.
- A video is a job with files: the workers read its sentences and know nothing of it. `video.py` is given paths the server made up, never a
  name or words on a command line.
- Videos are for selling things, so nothing in them may be for research only: not the font, the voice, or a default picture.
- `video.py`, `audio.py` and the font are also in the notebook of `kira-affiliate`: after a change run `python build.py` there. They must work with FFmpeg 4.4.
- `login.py` holds the login. `Gate` in `app.py` closes every address that is not in `OPEN` or under `/worker/`; keep it that way.
- The server must not import `vieneu`; only `hub.py` sees the Hugging Face token.
- Worker API changes touch `app.py` and `worker.py` or `painter.py` together. They are updated one machine at a time, so an old one must keep
  working with a new server.
- `vieneu` and both model revisions are pinned and must be the same on all machines, or segments of one text sound different.
- The painter's engine and model files are pinned in the `Dockerfile`; `SIGMAS` in `painter.py` belongs to that model.
- The owner's own voices: the page cuts the recording, the server keeps it in `data/voices/`, the worker copies the voice. Recordings of
  people never go to Hugging Face or into a log.
- Never log text, titles, prompts, passwords, keys or tokens, and keep prompts out of command lines. The pages set values as text only.
- `voices.json` and `static/voices/*.mp3` belong to the pinned `vieneu` version.

## Verification

`uv run pytest -q` in this directory (under a minute; needs ffmpeg, no model, no network). For the page: `uv run python tests/demo.py`, then
http://127.0.0.1:8095 (password `mat-khau-thu`). Do not build the images or deploy unless asked; `deploy/README.md` says how.
