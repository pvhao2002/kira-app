import json
import shutil

import pytest
from PIL import Image

from studio import comfy, montage, studio as module
from studio.comfy import Stopped
from studio.product import Product
from studio.studio import QUALITIES, Studio, frames_for, slug
from test_montage import clip, voice
from test_script import answer


class Engine:
    """In place of ComfyUI: makes a file of the right kind for each workflow."""

    def __init__(self, home):
        self.home, self.put, self.asked, self.sets = home, home / "in", [], []
        self.text = answer()

    def need(self, *sets, say):
        self.sets += sets

    def stop(self):
        pass

    def run(self, graphs, done, say):
        for n, graph in reversed([*enumerate(graphs)]):  # they may end in any order
            for inputs in (x["inputs"] for x in graph.values() if x["class_type"] in ("LoadImage", "LoadVideo")):
                assert (self.put / (inputs.get("image") or inputs.get("file"))).exists()
            self.asked.append(graph)
            out = self.home / f"made-{len(self.asked)}"
            kind = graph["out"]["class_type"]
            if kind == "PreviewAny":
                done(n, [self.text])
            elif kind == "SaveImage":
                Image.new("RGB", (768, 1360), (len(self.asked) * 9 % 255, 99, 99)).save(out.with_suffix(".png"))
                done(n, [out.with_suffix(".png")])
            else:
                done(n, [clip(out.with_suffix(".mp4"), 1)])


class Voice:
    def __init__(self):
        self.lines = []

    def read(self, lines, name, recording):
        for text, out in lines:
            self.lines.append(text)
            voice(out.with_suffix(".wav"), 0.8)
            shutil.move(out.with_suffix(".wav"), out)


@pytest.fixture
def work(tmp_path):
    photo = tmp_path / "ao.png"
    Image.new("RGB", (900, 900), "white").save(photo)
    made = Studio(tmp_path / "ao-thun", Engine(tmp_path), Voice(), say=lambda text: None)
    made.about(Product("https://x.vn/1", "Áo thun", pictures=[str(photo)]))
    return made


def everything(work):
    work.write("Thử đồ", 5)
    work.read("Nữ miền Nam")
    work.draw()
    work.film()
    return work.finish()


def test_from_photos_to_a_video(work):
    film = everything(work)
    # the script, the presenter, four pictures, four clips, four times sharper; the real photo needs nothing
    assert len(work.engine.asked) == 1 + 1 + 4 + 4 + 4
    assert montage.length(film) > 5 * 0.8
    assert {p.name for p in work.folder.iterdir()} == {"video.mp4", "anh-bia.jpg", "bai-dang.txt", "ao-thun.zip", "cac-buoc"}
    assert work.pictures[3] == work.clips[3] == work.photos[0]
    everything(work)
    assert len(work.engine.asked) == 14  # nothing is made twice


def test_only_what_changed_is_made_again(work):
    everything(work)
    work.script.shots[0].line = "Một câu khác hẳn để đọc lại xem sao nào."
    work.read("Nữ miền Nam")
    assert work.voice.lines[-1].startswith("Một câu khác") and len(work.voice.lines) == 6
    work.redo(2, "Clip")
    work.engine.sets.clear()
    work.draw()
    assert not work.engine.sets  # its models may be gone by now, and nothing needs them
    assert len(work.engine.asked) == 14
    work.film()
    assert len(work.engine.asked) == 16  # one clip, and that one sharper
    work.redo(1, "Ảnh")
    work.draw()
    work.film()
    assert len(work.engine.asked) == 19
    work.redo(0, "Ảnh")  # another presenter: every picture is another one
    work.draw()
    assert len(work.engine.asked) == 24


def test_it_goes_on_after_it_was_stopped(work, monkeypatch):
    work.write("Thử đồ", 5)
    work.read("Nữ miền Nam")
    real, count = work.engine.run, []
    def breaks(graphs, done, say):
        def some(n, found):
            if len(count) == 3:
                raise Stopped("x")
            count.append(n)
            done(n, found)
        real(graphs, some, say)
    monkeypatch.setattr(work.engine, "run", breaks)
    with pytest.raises(Stopped):
        work.draw()
    monkeypatch.setattr(work.engine, "run", real)
    before = len(work.engine.asked)
    work.draw()
    assert len(work.engine.asked) - before == 2  # the presenter and two pictures were kept


def test_the_owners_own_presenter(work, tmp_path):
    Image.new("RGB", (400, 700)).save(tmp_path / "nguoi.jpg")
    work.about(work.product, str(tmp_path / "nguoi.jpg"))
    work.write("Thử đồ", 5)
    work.draw()
    assert work.script.person == "the person in image 1" and len(work.engine.asked) == 5
    with pytest.raises(Stopped, match="người mẫu"):
        work.about(work.product, "/khong/co.jpg")


def test_the_draft_is_not_sharpened(work):
    work.quality = QUALITIES["Nháp nhanh"]
    everything(work)
    assert len(work.engine.asked) == 10 and comfy.SHARPENER not in work.engine.sets


def test_it_says_what_is_missing(work, tmp_path):
    with pytest.raises(Stopped, match="Chưa có ảnh"):
        work.about(Product(pictures=[]))
    with pytest.raises(Stopped, match="kịch bản trước"):
        work.draw()
    work.engine.text = "không biết"
    with pytest.raises(Stopped, match="chưa đúng khuôn"):
        work.write("Thử đồ", 5)
    work.engine.text = answer()
    work.write("Thử đồ", 5)
    with pytest.raises(Stopped, match="5 cảnh"):
        work.redo(6, "Ảnh")
    work.read("Nữ miền Nam")
    work.draw()
    work.film()
    with pytest.raises(Stopped, match="nhạc"):
        work.finish(music=str(tmp_path / "khong.mp3"))


def test_lengths_fit_wan():
    assert [frames_for(s, 16, 81) for s in (0.5, 3, 4.9, 9)] == [33, 49, 81, 81]
    assert all((frames_for(s / 7, 24, 121) - 1) % 4 == 0 for s in range(1, 60))


def test_names_for_folders():
    assert [slug("Áo Thun Đẹp 4 chiều!"), slug("日本"), slug("a" * 80)] == ["ao-thun-dep-4-chieu", "san-pham", "a" * 50]
    assert json and module
