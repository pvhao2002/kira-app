# Kira affiliate notebook

## Why

The owner sells through affiliate links and wants to paste a product link and a few photos and get a finished video in which someone wears,
eats, drinks or reviews the product. Their servers have no GPU, so it runs on the free GPUs of Google Colab and Kaggle. Sharp and good
looking goes before fast.

## Goals

- One notebook file that runs unchanged on both, with "Run all", and needs no account other than theirs.
- A model that looks at the photos writes the script and the prompts; the owner can change every word before anything expensive runs.
- Output ready to post: 1080x1920 MP4 with voice, captions, title, AI label, optional music; cover picture; caption, hashtags, checklist.
- One bad shot can be made again alone; a lost connection loses no finished step; several products in one go.

Not in it: lip sync, posting to TikTok, getting round the shops' bot protection, a web page.

## Approaches

1. **ComfyUI in the background, driven by our own code (chosen).** One engine for the writer, the painter, the clips and the sharpening, with
   int8 kernels made for the T4 and weights streamed from disk. Hidden behind notebook cells, because free Colab forbids web pages.
2. diffusers and transformers directly. No second process, but each model needs its own memory tricks to fit 16 GB and there are no fast int8 kernels.
3. Paid APIs. Best pictures, but money for each clip.

## Models (all allow commercial use)

| Step | Model | Why |
|---|---|---|
| Script and prompts | Qwen3.5-9B, 4 bit | sees photos, writes Vietnamese, fits one T4 |
| Presenter, shots | FLUX.2 klein 4B | takes the presenter and up to 3 product photos as references, 4 steps |
| Clips, "Đẹp" | Wan 2.2 I2V 14B, lightx2v's 4 step version | best motion with a free licence; 544x960, 16 frames a second |
| Clips, "Nháp nhanh" | FastWan 2.2 5B | 3 steps |
| Smooth, sharp | RIFE, then RelayVSR x2 | 32 frames a second at 1088x1920 in one step |
| Voice | VieNeu 3.9.2 | the same as kira-tts |

The separate 4 step LoRAs are not used: mixing them in while loading ran out of 15 GB of RAM, the ready mixed files did not.
Left out: Wan2.2-TI2V-5B-Turbo (CC BY-NC-SA), MiniMax-H3 (not licensed in the USA, the EU, the UK and Korea, where Colab's machines may be),
Qwen-Image-2.1 and FLUX.2 klein 9B (non-commercial).

## Flow

link, photos -> product -> script (editable) -> voice -> presenter -> picture for each shot -> clip as long as its line -> sharper -> montage -> zip.

The voice comes before the clips because it says how long they are. One shot shows the real photo, so the viewer sees once what will arrive.
With two GPUs there are two engines and the shots are shared out.

## Limits that are told to the owner

Kaggle's terms are for non-commercial use. Small print on packages is not exact. Shops often show nothing to programs, so name and price can be
typed in. The presenter does not speak; the voice is a voice-over. TikTok wants the AI label switched on.
