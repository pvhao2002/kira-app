import io

import numpy as np
import soundfile as sf
from PIL import Image

RATE = 48_000


class FakeHub:
    def __init__(self):
        self.files, self.pushes, self.error, self.during_push = {}, [], None, lambda: None

    def push(self, files, message):
        self.during_push()
        if self.error:
            raise self.error
        self.pushes.append(sorted(files))
        self.files |= {k: v if isinstance(v, bytes) else v.read_bytes() for k, v in files.items()}

    def delete(self, paths):
        if self.error:
            raise self.error
        for p in paths:
            self.files.pop(p, None)

    def link(self, path, download):
        if self.error:
            raise self.error
        return f"https://cdn.example/{path}?download={int(download)}"


def tone(path, hertz=300, seconds=0.5, rate=RATE, channels=1):
    wave = 0.4 * np.sin(2 * np.pi * hertz * np.arange(int(rate * seconds)) / rate)
    sf.write(path, np.repeat(wave[:, None], channels, axis=1), rate, format="FLAC")
    return path


def painting(width, height, format="PNG"):
    file = io.BytesIO()
    Image.effect_noise((width, height), 90).convert("RGB").save(file, format)
    return file.getvalue()
