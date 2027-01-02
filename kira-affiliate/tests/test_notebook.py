"""Runs the notebook's own cells, in order, with a stand-in for what needs a graphics card."""
import ast
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import nbformat
import pytest
from PIL import Image

HERE = Path(__file__).parents[1]
BOOK = json.loads((HERE / "kira_affiliate.ipynb").read_text("utf-8"))
CELLS = ["".join(c["source"]) for c in BOOK["cells"] if c["cell_type"] == "code"]


def test_it_is_a_valid_notebook_and_says_what_the_sources_say():
    nbformat.validate(nbformat.read(HERE / "kira_affiliate.ipynb", 4))
    done = subprocess.run([sys.executable, "build.py", "--check"], cwd=HERE, capture_output=True, text=True)
    assert done.returncode == 0, done.stderr


@pytest.mark.parametrize("cell", CELLS, ids=lambda c: c.splitlines()[0][:30])
def test_every_cell_is_python_and_every_field_has_a_choice_that_exists(cell):
    ast.parse(cell)
    for value, choices in re.findall(r'^\w+ = "(.*?)" #@param (\[.*\])', cell, re.M):
        assert value in json.loads(choices)


def test_choices_match_the_code():
    from studio.script import AUTO, KINDS
    from studio.studio import QUALITIES
    from studio.voice import VOICES
    found = dict(re.findall(r'^(\w+) = ".*?" #@param (\[.*\])', CELLS[1], re.M))
    assert [json.loads(found[k]) for k in ("KIEU", "GIONG_DOC", "CHAT_LUONG")] == [[AUTO, *KINDS], [*VOICES], [*QUALITIES]]


def test_run_all(tmp_path, monkeypatch, capsys):
    """As on a machine that is neither Colab nor Kaggle."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setattr(sys, "path", [*sys.path])
    kept = {k: v for k, v in sys.modules.items() if k.split(".")[0] in ("studio", "kira_tts")}
    Image.new("RGB", (600, 600), "white").save(tmp_path / "ao 1.png")
    world = {"__name__": "__main__"}
    try:
        exec(CELLS[0].replace("/tmp/kira-code", str(tmp_path / "code")), world)
        import studio.comfy as comfy
        import studio.ui as ui
        import studio.voice as voices
        from test_studio import Engine, Voice
        assert str(tmp_path) in comfy.__file__
        monkeypatch.setattr(comfy, "graphics_cards", lambda: 1)
        monkeypatch.setattr(comfy, "Engine", Engine)
        monkeypatch.setattr(comfy, "install", lambda home: None)
        fake = Voice()
        fake.install = lambda: None
        monkeypatch.setattr(voices, "Voice", lambda home: fake)
        shown = []
        monkeypatch.setattr(ui, "show", lambda title, file: shown.append(file.name))
        cell = CELLS[1].replace('TEN = ""', 'TEN = "Áo thun"').replace('ANH_SAN_PHAM = ""', f'ANH_SAN_PHAM = "{tmp_path / "ao 1.png"}"')
        for part in [cell, *CELLS[2:7]]:
            exec(part, world)
        made = len(world["engine"].asked)
        assert made == 14 and (tmp_path / "ao-thun/video.mp4").exists() and (tmp_path / "ao-thun/ao-thun.zip").exists()
        exec(CELLS[7], world)
        assert "Không có gì" in capsys.readouterr().out and len(world["engine"].asked) == made
        world["kich_ban"].shots[0][0].value = "Câu này tao vừa mới sửa lại cho hay."
        exec(CELLS[7], world)
        assert fake.lines[-1].startswith("Câu này tao") and len(world["engine"].asked) == made  # the line is read again; its clip is long enough
        many = CELLS[8].replace("DANH_SACH = [", f'DANH_SACH = [dict(ten="Hỏng", anh="/khong/co.jpg"), dict(ten="Trà", anh="{tmp_path / "ao 1.png"}", kieu="Thử đồ")')
        exec(many, world)
        assert "Bỏ qua: Chưa có ảnh" in capsys.readouterr().out and (tmp_path / "tra/video.mp4").exists()
    finally:
        for name in [n for n in sys.modules if n.split(".")[0] in ("studio", "kira_tts")]:
            del sys.modules[name]
        sys.modules.update(kept)
        shutil.rmtree(tmp_path / "code", ignore_errors=True)
