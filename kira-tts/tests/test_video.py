"""Putting a video together, with the real ffmpeg."""
import json
import subprocess

import pytest
from PIL import Image

from fakes import painting, tone
from kira_tts.video import Broken, captions, cuts, inspect, render, subtitles


def film(path, size="320x240", seconds=1.0, *more):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc2=size={size}:rate=25:duration={seconds}",
                    *more, str(path)], check=True)
    return path


def photo(path, width=800, height=800):
    path.write_bytes(painting(width, height, "JPEG"))
    return path


def about(path):
    return json.loads(subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_streams", "-of", "json", str(path)],
                                     check=True, capture_output=True).stdout)["streams"]


def test_captions_are_short_and_cover_the_sentence():
    text = "Chiếc máy xay này nhỏ gọn, chạy êm, mà giá chỉ có 199.000 đồng thôi các bạn ơi!"
    parts = captions(text, 2.0, 5.0)
    assert " ".join(t for *_, t in parts).replace(",", "") == text.replace(",", "")
    assert all(len(t) <= 42 for *_, t in parts) and len(parts) >= 3
    assert parts[0][0] == 2.0 and parts[-1][1] == pytest.approx(7.0)
    assert all(a[1] == b[0] and a[0] < a[1] for a, b in zip(parts, parts[1:]))


def test_a_number_gets_the_time_it_takes_to_say_it():
    (a, b, _), (c, d, _) = captions("Giá gốc là 1.299.000 đồng, hôm nay thì rẻ hơn nhiều.", 0, 4)
    assert b - a > d - c


def test_captions_show_what_was_written_not_orders_to_the_player():
    shown = subtitles([(0, 1, captions(r"Giảm {\pos(0,0)} 50%\Nhôm nay 🔥", 0, 1)[0][2])])
    line = shown.splitlines()[-1]
    assert line.startswith("Dialogue: 0,0:00:00.00,0:00:01.00,")
    assert "{" not in line and "\\" not in line and "🔥" not in line and "50%" in line


def test_scenes_change_where_a_sentence_starts():
    assert cuts(1, [0], 4) == [120]
    assert cuts(3, [0, 2.1, 5.8], 9) == [63, 111, 96]  # not at 3 and 6 s
    assert sum(cuts(12, [0, 1], 3.03)) == 91 and min(cuts(12, [0, 1], 3.03)) >= 1


def test_what_is_a_photo_and_what_is_a_clip(tmp_path):
    assert inspect(photo(tmp_path / "a")).moving is False
    assert inspect(film(tmp_path / "b.mp4")).moving is True
    (tmp_path / "c").write_bytes(b"#EXTM3U\n/etc/passwd\n")
    with pytest.raises(Broken):
        inspect(tmp_path / "c")
    with pytest.raises(Broken):
        inspect(tone(tmp_path / "d"))


def test_a_whole_video(tmp_path):
    media = [photo(tmp_path / "a"), film(tmp_path / "b.mov", "640x360", 0.4, "-c:v", "libx264", "-pix_fmt", "yuv420p"),
             photo(tmp_path / "c", 720, 1280)]
    parts = [(tone(tmp_path / "0.flac", seconds=1.0), 0.25, "Câu thứ nhất."), (tone(tmp_path / "1.flac", seconds=1.2), 0, "Câu thứ hai!")]
    out, steps = tmp_path / "final.mp4", []
    seconds = render(media, parts, out, steps.append)
    picture, sound = about(out)
    assert (picture["codec_name"], picture["width"], picture["height"], picture["pix_fmt"]) == ("h264", 1080, 1920, "yuv420p")
    assert int(picture["nb_read_frames"]) == round(seconds * 30) and picture["avg_frame_rate"] == "30/1"
    assert sound["codec_name"] == "aac" and abs(float(sound["duration"]) - seconds) < 0.1
    assert 2.45 + 0.3 <= seconds <= 2.45 + 1
    assert steps == [1, 2, 3]
    assert sorted(p.name for p in tmp_path.iterdir()) == ["0.flac", "1.flac", "a", "b.mov", "c", "final.mp4"]


def test_a_clip_that_cannot_be_used_is_an_error_not_a_half_video(tmp_path):
    clip = film(tmp_path / "b.mp4")
    clip.write_bytes(clip.read_bytes()[:3000])
    with pytest.raises(Broken):
        render([clip], [(tone(tmp_path / "0.flac"), 0, "Một.")], tmp_path / "final.mp4", lambda n: None)
    assert not (tmp_path / "final.mp4").exists()


def test_the_product_keeps_its_colour(tmp_path):
    Image.new("RGB", (900, 1600), (230, 90, 30)).save(tmp_path / "a", "JPEG", quality=95)
    render([tmp_path / "a"], [(tone(tmp_path / "0.flac"), 0, "Một.")], tmp_path / "final.mp4", lambda n: None)
    picture = about(tmp_path / "final.mp4")[0]
    assert {picture.get(k) for k in ("color_space", "color_transfer", "color_primaries")} == {"bt709"}
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(tmp_path / "final.mp4"), "-vf", "scale=in_color_matrix=bt709", "-frames:v", "1",
                    str(tmp_path / "frame.png")], check=True)
    with Image.open(tmp_path / "frame.png") as frame:
        shown = frame.convert("RGB").getpixel((540, 300))
    assert all(abs(a - b) <= 5 for a, b in zip(shown, (230, 90, 30))), shown
