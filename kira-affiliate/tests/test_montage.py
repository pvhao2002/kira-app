import subprocess

import numpy as np
import pytest
import soundfile as sf
from PIL import Image

from kira_tts import video
from studio import montage
from studio.montage import length, stretch


def clip(path, seconds, size="108x192", fps=16):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc2=s={size}:r={fps}:d={seconds}", "-pix_fmt", "yuv420p", str(path)], check=True)
    return path


def voice(path, seconds, hertz=220):
    sf.write(path, 0.3 * np.sin(np.arange(int(48000 * seconds)) * hertz * 6.283 / 48000).astype("float32"), 48000)
    return path


def frame(film, at, out):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(at), "-i", str(film), "-frames:v", "1", str(out)], check=True)
    return np.asarray(Image.open(out).convert("RGB")).astype(int)


@pytest.fixture(scope="module")
def made(tmp_path_factory):
    at = tmp_path_factory.mktemp("film")
    Image.new("RGB", (600, 400), (20, 160, 60)).save(at / "that.jpg", quality=95)
    voice(at / "nhac.wav", 2, 880)
    shots = [clip(at / "1.mp4", 1), at / "that.jpg"]
    parts = [(voice(at / "a.flac", 1.5), "Câu thứ nhất nói chuyện {này}."), (voice(at / "b.flac", 1), "Câu thứ hai.")]
    seconds = montage.montage(shots, parts, at / "video.mp4", "Nhìn là mê", True, at / "nhac.wav", lambda text: None)
    return at, seconds


def test_the_video_is_full_hd_and_as_long_as_the_voice(made):
    at, seconds = made
    found = video.inspect(at / "video.mp4")
    assert (found.width, found.height) == (1080, 1920)
    assert seconds == pytest.approx(1.5 + 1 + 2 * montage.GAP + video.TAIL, abs=0.05) and length(at / "video.mp4") == pytest.approx(seconds, abs=0.1)


def test_each_shot_is_under_its_own_line(made):
    at, _ = made
    before, after = (frame(at / "video.mp4", t, at / "f.png")[760, 540] for t in (1.65, 1.85))
    assert abs(after - (20, 160, 60)).max() < 12 < abs(before - (20, 160, 60)).max()


def test_title_and_label(made):
    at, _ = made
    first, later = frame(at / "video.mp4", 0.5, at / "f.png"), frame(at / "video.mp4", 2.9, at / "f.png")
    red = lambda picture: ((abs(picture[330:520] - (224, 42, 42)).max(-1)) < 30).sum()
    assert red(first) > 5000 > 100 > red(later)
    assert later[215:260, 48:500].max() > 180  # the label stays


def test_music_is_there_and_lower_than_the_voice(made):
    at, _ = made
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(at / "video.mp4"), "-ac", "1", str(at / "s.wav")], check=True)
    sound, rate = sf.read(at / "s.wav")
    power = np.abs(np.fft.rfft(sound[:rate]))
    assert 0.02 < power[870:890].max() / power[210:230].max() < 0.3


@pytest.mark.parametrize("wanted", [0.8, 1.2, 2.5])
def test_a_short_clip_is_drawn_out(tmp_path, wanted):
    shot = clip(tmp_path / "c.mp4", 1)
    made = stretch(shot, wanted, tmp_path / "long.mp4")
    assert length(made) >= wanted - 0.07 and (made == shot) == (wanted < 0.9)


def test_without_title_label_and_music(tmp_path):
    montage.montage([clip(tmp_path / "1.mp4", 1)], [(voice(tmp_path / "a.flac", 1), "Một câu.")], tmp_path / "v.mp4", labelled=False, say=lambda t: None)
    assert frame(tmp_path / "v.mp4", 0.5, tmp_path / "f.png").shape == (1920, 1080, 3)
    assert montage.cover(tmp_path / "v.mp4", tmp_path / "bia.jpg").exists()
