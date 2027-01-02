# kira-affiliate — module rules

Scope: `kira-affiliate/`. One notebook for Google Colab and Kaggle: product link and photos in, upright affiliate video out. Design:
`docs/superpowers/specs/2027-01-02-kira-affiliate-notebook-design.md` at the repo root.

- `kira_affiliate.ipynb` is made by `build.py` from `studio/` and from `video.py`, `audio.py` and the font of `kira-tts`. Never edit it by hand:
  change the source, run `python build.py`, commit both. A test fails when they differ, so a change to those files of `kira-tts` needs it too.
- `comfy.py` has the workflows, the model files and everything about processes; `script.py` the prompts; `product.py` links and photos;
  `studio.py` the steps; `montage.py` ffmpeg; `ui.py` what differs between Colab and Kaggle.
- Videos are for selling: only models and fonts that allow commercial use. Wan2.2-TI2V-5B-Turbo is CC BY-NC-SA and must not come in.
- No web page or tunnel (ComfyUI's, Gradio): free Colab forbids it. ComfyUI listens on 127.0.0.1 only.
- It must fit a T4: 16 GB of VRAM, about 12 GB of RAM, 60 GB of disk. It must work without bf16.
- Everything made is kept under a name that is a hash of what it was made from. Put whatever changes a result into that name.
- The script may say only what the page, the owner and the photos say. No invented prices, reviews or health claims.

## Verification

`uv run pytest -q` in this directory (about a minute; needs ffmpeg, no model, no network).
