"""Shots, voice, captions, title and music into one upright Full HD video. The captions and scenes are those of kira-tts."""
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from kira_tts import video
from kira_tts.video import FPS, HEIGHT, WIDTH, Broken

# kira-tts saves room on its server; here the picture counts.
video.CODEC = ("-c:v", "libx264", "-preset", "slow", "-crf", "16", "-maxrate", "25M", "-bufsize", "50M", "-pix_fmt", "yuv420p", "-profile:v", "high",
               "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv")
LABEL = "Hình minh hoạ tạo bằng AI"
HOOK_SECONDS = 2.6
SLOWEST = 1.35  # a clip may be drawn out this much before anyone sees it
GAP = 0.25  # seconds between two lines
MUSIC = 0.11  # as loud as this part of the voice
# The title in a box over the first seconds, the label small below the tabs of TikTok.
STYLES = (f"Style: Title,Be Vietnam Pro ExtraBold,92,&H00FFFFFF,&H002A2AE0,&H002A2AE0,8,110,110,330,3,22,0\n"
          f"Style: Label,Be Vietnam Pro ExtraBold,34,&H30FFFFFF,&H60101010,&H80000000,7,48,48,215,1,3,0\n")


def montage(shots: list[Path], parts: list[tuple[Path, str]], out: Path, title: str = "", labelled: bool = True, music: Path | None = None,
            say=print) -> float:
    """``parts`` are the lines, one for each shot: their audio and their words. Returns the length in seconds."""
    with tempfile.TemporaryDirectory(dir=out.parent) as folder:
        work = Path(folder)
        timed = [(audio, GAP, text) for audio, text in parts]
        starts, spoken, seconds = video._voice(timed, work / "voice.wav")
        shown = []
        for i, (begin, end) in enumerate(spoken):
            shown += video.captions(parts[i][1], begin, end - begin)
            shown[-1] = (shown[-1][0], spoken[i + 1][0] if i + 1 < len(spoken) else seconds, shown[-1][2])
        (work / "captions.ass").write_text(titles(video.subtitles(shown), title, LABEL if labelled else "", seconds), "utf-8")
        marks = [round(s * FPS) for s in [*starts, seconds]]
        for n, shot in enumerate(shots):
            frames = marks[n + 1] - marks[n]
            video._scene(stretch(shot, frames / FPS, work / f"long-{n}.mp4"), work, n, marks[n], frames)
            say(f"Ghép cảnh {n + 1}/{len(shots)}")
        (work / "scenes.txt").write_text("".join(f"file scene-{n}.mp4\n" for n in range(len(shots))))
        sound = "[1:a]loudnorm=I=-14:TP=-1.5[a]"
        if music:
            sound = (f"[1:a]loudnorm=I=-15:TP=-2,aresample=48000[v];[2:a]aresample=48000,loudnorm=I=-15:TP=-2,volume={MUSIC},"
                     f"afade=t=out:st={max(0, seconds - 1.2):.2f}:d=1.2[m];[v][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.85[a]")
        video._ffmpeg(work, "-f", "concat", "-i", "scenes.txt", "-i", "voice.wav", *(("-stream_loop", "-1", "-i", str(music)) if music else ()),
                      "-filter_complex", sound, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-ar", "48000", "-c:a", "aac", "-b:a", "192k",
                      "-t", f"{marks[-1] / FPS:.3f}", "-movflags", "+faststart", "video.mp4")
        (work / "video.mp4").replace(out)
        return marks[-1] / FPS


def titles(captions: str, title: str, label: str, seconds: float) -> str:
    """Adds the title and the label to the captions."""
    plain = video.subtitles([(0.0, HOOK_SECONDS, title), (0.0, seconds, label)]).splitlines()[-2:]
    added = [line.replace(",Default,", f",{style},", 1) for line, style, text in zip(plain, ("Title", "Label"), (title, label)) if text]
    return "\n".join([captions.replace("\n\n[Events]", f"\n{STYLES}\n[Events]", 1), *added])


def stretch(shot: Path, seconds: float, out: Path) -> Path:
    """A clip that is too short goes slower, and what is then missing runs backwards, so nothing jumps. Photos are as long as they have to be."""
    if shot.suffix != ".mp4":  # by such a name as 1.jpg FFmpeg would look for a row of pictures, which is not allowed there
        return Path(shutil.copyfile(shot, out.with_suffix("")))
    has = length(shot)
    need = seconds + 0.1
    if has >= need:
        return shot
    slower = min(SLOWEST, need / has)
    chain = f"setpts={slower}*PTS"
    if has * slower < need - 0.01:
        chain += ",split[a][b];[b]reverse,setpts=PTS-STARTPTS[c];[a][c]concat=n=2:v=1"
    video._ffmpeg(out.parent, "-i", str(shot), "-an", "-filter_complex", f"[0:v]{chain}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", str(out))
    return out


def length(film: Path) -> float:
    found = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(film)], stdin=subprocess.DEVNULL, capture_output=True)
    try:
        return float(json.loads(found.stdout)["format"]["duration"])
    except (ValueError, KeyError) as e:
        raise Broken(f"không đọc được {film.name}") from e


def cover(film: Path, out: Path) -> Path:
    video._ffmpeg(out.parent, "-ss", "1", "-i", str(film), "-frames:v", "1", "-q:v", "2", "-f", "mjpeg", str(out))
    return out


assert (WIDTH, HEIGHT) == (1080, 1920)
