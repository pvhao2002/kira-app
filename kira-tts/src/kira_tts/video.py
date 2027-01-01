"""Puts photos, clips, the read sentences and their captions together into one upright MP4, with ffmpeg."""
import json
import subprocess
import tempfile
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile as sf

from .audio import RATE, settle

WIDTH, HEIGHT, FPS = 1080, 1920, 30
TAIL = 0.5  # seconds after the last word
ZOOM = 0.08
CAPTION, CAPTION_MAX, CAPTION_MIN = 32, 42, 14  # characters; two lines at most
LONGEST_STEP = 30 * 60
FONTS = Path(__file__).parent / "fonts"
# Nothing that can point at other files, such as a playlist.
FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,jpeg_pipe,png_pipe,webp_pipe"
CODEC = ("-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "10M", "-bufsize", "20M", "-pix_fmt", "yuv420p",
         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-threads", "2")
# Above the buttons and the description that TikTok lays over the lowest quarter.
STYLE = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {WIDTH}
PlayResY: {HEIGHT}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Alignment, MarginL, MarginR, MarginV, BorderStyle, Outline, Shadow
Style: Default,Be Vietnam Pro ExtraBold,82,&H00FFFFFF,&H00101010,&H80000000,2,90,90,400,1,7,0

[Events]
Format: Layer, Start, End, Style, Text"""


class Broken(Exception):
    """Says what went wrong in words for the page, and without what the owner wrote."""


@dataclass(frozen=True)
class Medium:
    moving: bool
    width: int
    height: int
    hdr: bool


def inspect(path: Path) -> Medium:
    result = subprocess.run(["ffprobe", "-v", "error", "-format_whitelist", FORMATS, "-select_streams", "v:0", "-show_entries",
                             "stream=width,height,color_transfer:stream_side_data=rotation:format=format_name", "-of", "json", str(path)],
                            stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
    found = json.loads(result.stdout or b"{}")
    stream = next(iter(found.get("streams", [])), {})
    if result.returncode or not stream.get("width"):
        raise Broken("không phải ảnh hay clip mà máy chủ mở được")
    size = stream["width"], stream["height"]
    if any(abs(int(s.get("rotation", 0))) % 180 == 90 for s in stream.get("side_data_list", [])):
        size = size[::-1]
    return Medium(not found["format"]["format_name"].endswith("_pipe"), *size,
                  stream.get("color_transfer") in ("arib-std-b67", "smpte2084"))


def render(media: list[Path], parts: list[tuple[Path, float, str]], out: Path, on_scene: Callable[[int], None]) -> float:
    """``parts`` are the sentences: their audio, the pause after them, their words. Returns the length in seconds."""
    with tempfile.TemporaryDirectory(dir=out.parent) as folder:
        work = Path(folder)
        starts, spoken, seconds = _voice(parts, work / "voice.wav")
        shown = []
        for i, (begin, end) in enumerate(spoken):
            shown += captions(parts[i][2], begin, end - begin)
            shown[-1] = (shown[-1][0], spoken[i + 1][0] if i + 1 < len(spoken) else seconds, shown[-1][2])
        (work / "captions.ass").write_text(subtitles(shown), "utf-8")
        frames, first = cuts(len(media), starts, seconds), 0
        for n, (path, count) in enumerate(zip(media, frames), 1):
            try:
                _scene(path, work, n, first, count)
            except Broken as e:
                raise Broken(f"File thứ {n}: {e}") from e
            first += count
            on_scene(n)
        (work / "scenes.txt").write_text("".join(f"file scene-{n}.mp4\n" for n in range(1, len(media) + 1)))
        _ffmpeg(work, "-f", "concat", "-i", "scenes.txt", "-i", "voice.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy",
                "-af", "loudnorm=I=-14:TP=-1.5", "-ar", str(RATE), "-c:a", "aac", "-b:a", "160k", "-t", f"{first / FPS:.3f}",
                "-movflags", "+faststart", "video.mp4")
        settle(work / "video.mp4", out)
        return first / FPS


def write_preview(video: Path, out: Path) -> None:
    _ffmpeg(out.parent, "-ss", "0.7", "-i", str(video), "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", "-f", "mjpeg", str(out))


def captions(text: str, start: float, seconds: float) -> list[tuple[float, float, str]]:
    """The sentence in pieces that are read at a glance.

    ponytail: inside a sentence the time is shared out by length, which is some tenths of a second off; an aligner would know it."""
    words = "".join(c for c in text if unicodedata.category(c) not in ("So", "Sk", "Cn") and c != "\ufe0f").split()
    groups: list[str] = []
    closed = True
    for word in words:
        if closed or len(groups[-1]) + 1 + len(word) > CAPTION:
            groups.append(word)
        else:
            groups[-1] += f" {word}"
        closed = len(groups[-1]) >= CAPTION_MIN and groups[-1][-1] in ",.!?;:…"
    if len(groups) > 1 and len(groups[-1]) < CAPTION_MIN and len(groups[-2]) + 1 + len(groups[-1]) <= CAPTION_MAX:
        groups[-2:] = [f"{groups[-2]} {groups[-1]}"]
    weights = [len(g) + 3 * sum(c.isdigit() for c in g) + 4 * (g[-1] in ",.!?;:…") for g in groups]
    shown, begin = [], start
    for i, group in enumerate(groups):
        end = start + seconds * sum(weights[:i + 1]) / sum(weights)
        shown.append((begin, end, group.rstrip(",.;:") or group))
        begin = end
    return shown


def subtitles(shown: list[tuple[float, float, str]]) -> str:
    """The captions as an ASS file, in which { and \\ would be orders."""
    def at(seconds: float) -> str:
        hundredths = round(seconds * 100)
        return f"{hundredths // 360000}:{hundredths // 6000 % 60:02}:{hundredths // 100 % 60:02}.{hundredths % 100:02}"
    def plain(text: str) -> str:
        return text.translate({ord("{"): "(", ord("}"): ")", ord("\\"): "/", ord("\n"): " "})
    return "\n".join([STYLE, *(f"Dialogue: 0,{at(a)},{at(b)},Default,{plain(text)}" for a, b, text in shown)])


def cuts(scenes: int, starts: list[float], seconds: float) -> list[int]:
    """How many frames each scene gets: all the same, but a change waits for, or comes at, the start of a sentence that is near."""
    each, ends = seconds / scenes, [0.0]
    for n in range(1, scenes):
        near = min(starts, key=lambda s: abs(s - n * each))
        ends.append(near if abs(near - n * each) < 0.35 * each else n * each)
    marks = [round(e * FPS) for e in [*ends, seconds]]
    return [b - a for a, b in zip(marks, marks[1:])]


def _voice(parts: list[tuple[Path, float, str]], out: Path) -> tuple[list[float], list[tuple[float, float]], float]:
    """Joins the sentences. When each file starts, and from when to when there is speech in it."""
    starts, spoken, at = [], [], 0
    with sf.SoundFile(out, "w", RATE, 1, "PCM_16") as file:
        for path, gap, _ in parts:
            wave = sf.read(path, dtype="float32")[0]
            loud = np.flatnonzero(np.abs(wave) > 0.03 * np.abs(wave).max())
            begin, end = (loud[0], loud[-1]) if len(loud) else (0, len(wave))
            starts.append(at / RATE)
            spoken.append(((at + begin) / RATE, (at + end) / RATE))
            file.write(wave)
            file.write(np.zeros(int(RATE * gap), "float32"))
            at += len(wave) + int(RATE * gap)
        file.write(np.zeros(int(RATE * (TAIL + 0.1)), "float32"))  # a little more than the last frame needs
    return starts, spoken, at / RATE + TAIL


def _scene(path: Path, work: Path, n: int, first: int, frames: int) -> None:
    medium = inspect(path)
    # A photo is twice as large while it is moved, or it would tremble: the movement is less than a pixel for each frame.
    times = 1 if medium.moving else 2
    size = f"{WIDTH * times}:{HEIGHT * times}"
    normal = (",zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv"
              if medium.hdr else ",scale=out_color_matrix=bt709:out_range=tv")  # a photo has other numbers for the same colour
    if 0.5 < medium.width / medium.height < 0.63:  # upright already: fill the picture
        shape = f"scale={size}:force_original_aspect_ratio=increase,crop={size}{normal},format=yuv420p"
    else:  # all of it, in front of itself out of focus; a little above the middle, because the captions are below
        shape = (f"scale={size}:force_original_aspect_ratio=decrease:force_divisible_by=2{normal},format=yuv420p,split[front][back];"
                 f"[back]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,gblur=14,eq=brightness=-0.1,scale={size}[wide];"
                 f"[wide][front]overlay=(W-w)/2:(H-h)*0.4")
    if medium.moving:
        source, move = ("-stream_loop", "-1"), ""
    else:
        source = ()
        zoom = f"1+{ZOOM}*{f'on/{frames}' if n % 2 else f'(1-on/{frames})'}"
        move = f",zoompan=z='{zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d={frames}:s={WIDTH}x{HEIGHT}:fps={FPS}"
    begin = f"fps={FPS}," if medium.moving else ""
    _ffmpeg(work, *source, "-format_whitelist", FORMATS, "-i", str(path), "-an", "-filter_complex",
            f"[0:v]{begin}{shape}{move},setsar=1,setpts=(N+{first})/{FPS}/TB,"
            f"ass=f=captions.ass:fontsdir='{FONTS}',setpts=N/{FPS}/TB,"
            "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv",
            "-frames:v", str(frames), "-r", str(FPS), *CODEC, f"scene-{n}.mp4")


def _ffmpeg(work: Path, *args: str) -> None:
    try:
        result = subprocess.run(["nice", "-n", "15", "ffmpeg", "-v", "error", "-y", "-filter_complex_threads", "2", *args], cwd=work,
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=LONGEST_STEP)
    except subprocess.TimeoutExpired as e:
        raise Broken("ghép quá lâu") from e
    if result.returncode:
        raise Broken("hết bộ nhớ" if result.returncode in (-9, 137) else f"ffmpeg dừng với mã {result.returncode}")
