"""Reads the lines aloud with VieNeu, in an environment of its own: its packages do not fit those of the notebook."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

from .comfy import Stopped, _run

VIENEU = "vieneu==3.9.2"
VOICES = {"Nữ miền Nam": "Mỹ Duyên", "Nam miền Nam": "Adam", "Nữ miền Bắc": "Trúc Ly", "Nam miền Bắc": "Hải Đăng", "Nữ miền Trung": "Ngọc Trân", "Nam miền Trung": "Quang Sơn"}
READ = """
import json, sys
import soundfile as sf
from vieneu import Vieneu
job = json.load(open(sys.argv[1], encoding="utf-8"))
tts = Vieneu(backend="onnx", device="cpu", precision="fp32")
voice = job["voice"]
if job["recording"]:
    speaker, codes = tts.encode_reference(job["recording"])
    voice = {"speaker_emb": speaker, "codes": codes}
for text, out in job["lines"]:
    sf.write(out, tts.infer(text, voice=voice), 48000, format="FLAC")
    print("ok", flush=True)
"""
# The part of a recording that is copied: no silence at the start, then eight seconds.
CUT = "silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.1,atrim=0:8,asetpts=PTS-STARTPTS,loudnorm=I=-18:TP=-2"


class Voice:
    def __init__(self, home: Path, python: str | None = None):
        self.home, self.python = home, python or str(home / "voice/bin/python")

    def install(self, say=print) -> None:
        if Path(self.python).exists() and (self.home / "voice-ready").exists():
            return
        say("Đang cài giọng đọc…")
        _run(sys.executable, "-m", "pip", "install", "-q", "virtualenv")
        _run(sys.executable, "-m", "virtualenv", "-q", "--clear", str(self.home / "voice"))
        _run(self.python, "-m", "pip", "install", "-q", VIENEU)
        (self.home / "voice-ready").touch()

    def read(self, lines: list[tuple[str, Path]], voice: str, recording: str = "") -> None:
        """Writes one FLAC for each text. ``voice`` is a key of VOICES or a name VieNeu knows."""
        if not lines:
            return
        self.home.mkdir(parents=True, exist_ok=True)
        cut = cut_recording(Path(recording), self.home / "recording.wav") if recording else None
        job = self.home / "voice.json"
        unfinished = [out.with_suffix(".part") for _, out in lines]
        job.write_text(json.dumps({"voice": VOICES.get(voice, voice), "recording": str(cut or ""),
                                   "lines": [(text, str(out)) for (text, _), out in zip(lines, unfinished)]}), "utf-8")
        done = subprocess.run([self.python, "-c", READ, str(job)], stdin=subprocess.DEVNULL, capture_output=True, text=True)
        if done.returncode or not all(p.exists() for p in unfinished):
            raise Stopped(f"Đọc không được:\n{done.stderr.strip()[-600:]}")
        for (_, out), made in zip(lines, unfinished):
            made.rename(out)


def cut_recording(source: Path, out: Path) -> Path:
    if not source.exists():
        raise Stopped(f"Không thấy file ghi âm {source}")
    done = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(source), "-vn", "-af", CUT, "-ac", "1", "-ar", "24000", str(out)],
                          stdin=subprocess.DEVNULL, capture_output=True)
    if done.returncode or out.stat().st_size < 24000 * 2 * 3:
        raise Stopped("File ghi âm phải có ít nhất 3 giây tiếng nói rõ.")
    return out


def has_ffmpeg() -> bool:
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))
