import pytest
from PIL import Image

from studio import comfy, ui
from studio.comfy import Stopped
from test_montage import clip


def test_what_is_shown_is_small(tmp_path, capsys):
    big = clip(tmp_path / "a.mp4", 2, "1080x1920", 30)
    assert 0 < len(ui.small_film(big)) < big.stat().st_size / 3
    ui.show("Clip", big)
    Image.new("RGB", (1536, 1024)).save(tmp_path / "b.png")
    ui.show("Ảnh", tmp_path / "b.png")


def test_kaggle_takes_its_inputs_and_knows_the_presenter(tmp_path, monkeypatch):
    monkeypatch.setattr(ui, "where", lambda: "kaggle")
    for name in ("bo/ao.JPG", "bo/Nguoi mau.png", "bo/ghi-chu.txt"):
        (tmp_path / name).parent.mkdir(exist_ok=True)
        (tmp_path / name).touch()
    monkeypatch.setattr(ui, "Path", lambda p: tmp_path if p == "/kaggle/input" else type(tmp_path)(p))
    products, person = ui.photos("", tmp_path)
    assert [p.rsplit("/", 1)[1] for p in products] == ["ao.JPG"] and person.endswith("Nguoi mau.png")


def test_typed_photos_go_first(tmp_path):
    assert ui.photos("https://x.vn/a.jpg\n/a/nguoi-1.jpg", tmp_path) == (["https://x.vn/a.jpg"], "/a/nguoi-1.jpg")


def test_without_a_graphics_card_it_stops_at_once(tmp_path, monkeypatch):
    monkeypatch.setattr(comfy, "graphics_cards", lambda: 0)
    for place, says in (("kaggle", "T4 x2"), ("colab", "Change runtime type"), ("khac", "NVIDIA")):
        monkeypatch.setattr(ui, "where", lambda: place)
        with pytest.raises(Stopped, match=says):
            ui.check(tmp_path)
