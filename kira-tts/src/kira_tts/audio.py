"""Check what a worker sent, and join segments into the MP3 the owner gets."""
import os
from pathlib import Path

import numpy as np
import soundfile as sf

RATE = 48_000
# libsndfile maps 0..1 onto 320..32 kbps at a constant rate; this is 128.
MP3 = dict(format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="CONSTANT", compression_level=0.667)


def check_flac(path: Path) -> None:
    try:
        info = sf.info(path)
    except (sf.SoundFileError, OSError) as e:
        raise ValueError("not audio") from e
    if (info.format, info.samplerate, info.channels) != ("FLAC", RATE, 1) or info.duration <= 0.1:
        raise ValueError("not 48 kHz mono FLAC with sound in it")


def check_clip(path: Path) -> None:
    """A recording of a voice, as the page cuts it."""
    try:
        info = sf.info(path)
        if (info.format, info.channels) != ("WAV", 1) or not 16_000 <= info.samplerate <= RATE:
            raise ValueError("Máy chủ không đọc được đoạn ghi âm này.")
        if not 3 <= info.duration <= 9:
            raise ValueError("Đoạn ghi âm phải dài từ 3 giây tới 9 giây.")
        loudest = np.abs(sf.read(path, dtype="float32")[0]).max()
    except (sf.SoundFileError, OSError) as e:
        raise ValueError("Máy chủ không đọc được đoạn ghi âm này.") from e
    if loudest < 0.01:
        raise ValueError("Đoạn ghi âm này không có tiếng.")


def join(parts: list[tuple[Path, float]], out: Path) -> float:
    unfinished = out.with_suffix(".part")
    frames = 0
    with sf.SoundFile(unfinished, "w", RATE, 1, **MP3) as mp3:
        for path, gap in parts:
            wave = np.concatenate([sf.read(path, dtype="float32")[0], np.zeros(int(RATE * gap), "float32")])
            mp3.write(wave)
            frames += len(wave)
    settle(unfinished, out)
    return frames / RATE


def settle(unfinished: Path, out: Path) -> None:
    """Rename only once the bytes are on the disk: after a power cut the database must not know a file that is empty."""
    with unfinished.open("rb+") as file:
        os.fsync(file.fileno())
    os.replace(unfinished, out)
