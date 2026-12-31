import sys
import threading
import time
from pathlib import Path

import httpx
import pytest

from fakes import painting
from kira_tts import painter

CLAIM = {"id": "ab12", "lease": "a:1", "prompt": "-p là một mô tả bí mật", "width": 1024, "height": 1024, "seed": 7}


def engine(tmp_path, code):
    """A small program in place of sd-cli, called with the same words."""
    (tmp_path / "out.png").write_bytes(painting(64, 64))
    file = tmp_path / "engine.py"
    file.write_text(f"import sys, time, pathlib, shutil\nargs = sys.argv\nvalue = lambda n: args[args.index(n) + 1]\n"
                    f"done = {str(tmp_path / 'out.png')!r}\n" + code, "utf-8")
    return [sys.executable, "-u", str(file)]


PAINTS = """
for n in range(1, 9):
    print(f"  |==>   | {n}/8 - 255.09s/it - ETA 17:40\\x1b[K", end="\\r")
print("  |==>   | 3/25 - 2.10s/it - ETA 00:40", end="\\r")
shutil.copy(done, value("-o"))
"""


def paint(tmp_path, code, stopped=None, claim=CLAIM):
    steps = []
    return painter.paint(claim, steps.append, stopped or threading.Event(), engine(tmp_path, code), Path("/models"), 3), steps


def test_a_picture_and_its_steps(tmp_path):
    picture, steps = paint(tmp_path, PAINTS)
    assert picture == (tmp_path / "out.png").read_bytes()
    assert steps[-1] == 8 and steps == sorted(steps)


def test_what_the_engine_is_asked(tmp_path):
    words = tmp_path / "args"
    paint(tmp_path, f"pathlib.Path({str(words)!r}).write_text('\\n'.join(args[1:]) + '\\n@' + pathlib.Path(value('--prompt-file')).read_text('utf-8'), 'utf-8')\n" + PAINTS)
    asked, prompt = words.read_text("utf-8").split("\n@")
    assert prompt == CLAIM["prompt"]
    assert "bí mật" not in asked  # other users of the machine can see the arguments
    assert "--disable-image-metadata" in asked  # a shared picture must not carry its prompt
    for pair in ("-W\n1024", "-H\n1024", "-s\n7", "-t\n3", "--steps\n8", "--cfg-scale\n1"):
        assert pair in asked
    sigmas = asked.split("--sigmas\n")[1].split("\n")[0].split(",")
    assert len(sigmas) == 9 and sigmas[0] == "1.0" and sigmas[-1] == "0.0"


def test_nothing_stays_behind(tmp_path, monkeypatch):
    monkeypatch.setattr(painter.tempfile, "tempdir", str(tmp_path))
    before = set(tmp_path.iterdir())
    paint(tmp_path, PAINTS)
    assert {p.name for p in set(tmp_path.iterdir()) - before} <= {"engine.py", "out.png"}


@pytest.mark.parametrize(("code", "reason"), [
    ("print('[E] cannot load: -p là một mô tả bí mật --- model.cpp:12'); sys.exit(3)", "máy vẽ dừng với mã 3"),
    ("import os; os.kill(os.getpid(), 9)", "hết RAM"),
    ("pass", "máy vẽ không trả ảnh")])
def test_errors_say_why_without_the_prompt(tmp_path, caplog, code, reason):
    with pytest.raises(painter.PaintError, match=reason) as e:
        paint(tmp_path, code)
    assert "bí mật" not in str(e.value) + caplog.text


def test_the_place_of_an_engine_error_is_logged(tmp_path, caplog):
    with pytest.raises(painter.PaintError):
        paint(tmp_path, "print('[E] cannot load: x --- model.cpp:12'); sys.exit(3)")
    assert "model.cpp:12" in caplog.text


def test_stopping_at_once(tmp_path):
    stopped = threading.Event()
    threading.Timer(0.5, stopped.set).start()
    started = time.monotonic()
    with pytest.raises(painter.Stopped):
        paint(tmp_path, "time.sleep(60)", stopped)
    assert time.monotonic() - started < 10


def client(answer):
    calls = []

    def handle(request):
        calls.append((request.method, request.url.path, request.content))
        return answer(request, calls)
    return httpx.Client(base_url="http://x", transport=httpx.MockTransport(handle)), calls


def server(request, calls):
    return httpx.Response(200, json=CLAIM) if request.url.path.endswith("claim") else httpx.Response(204)


def test_one_round(monkeypatch):
    http, calls = client(server)
    assert painter.work_once(http, lambda claim, step, stopped: b"png", pause=lambda s: None)
    assert [c[:2] for c in calls] == [("POST", "/worker/pictures/claim"), ("PUT", "/worker/pictures/ab12/image")]


def test_nothing_to_do():
    http, _ = client(lambda request, calls: httpx.Response(204))
    assert not painter.work_once(http, None)


def test_the_steps_are_reported_and_a_deleted_picture_stops(monkeypatch):
    monkeypatch.setattr(painter, "BEAT_SECONDS", 0.05)
    http, calls = client(lambda request, calls: httpx.Response(410) if b'"step":2' in request.content.replace(b" ", b"") else server(request, calls))

    def paints(claim, step, stopped):
        time.sleep(0.2)
        step(2)
        assert stopped.wait(5)
        raise painter.Stopped
    assert painter.work_once(http, paints)
    assert not [c for c in calls if c[0] == "PUT" or c[1].endswith("fail")]


def test_a_server_that_is_away_does_not_stop_the_painting(monkeypatch):
    monkeypatch.setattr(painter, "BEAT_SECONDS", 0.02)

    def answer(request, calls):
        if request.url.path.endswith("heartbeat"):
            raise httpx.ConnectError("away")
        return server(request, calls)
    http, calls = client(answer)

    def paints(claim, step, stopped):
        assert not stopped.wait(0.3)
        return b"png"
    painter.work_once(http, paints)
    assert calls[-1][0] == "PUT"


def test_sending_until_the_server_is_back():
    def answer(request, calls):
        if request.method == "PUT" and sum(c[0] == "PUT" for c in calls) < 20:
            return httpx.Response(502)
        return server(request, calls)
    http, calls = client(answer)
    painter.work_once(http, lambda *_: b"png", pause=lambda s: None)
    assert sum(c[0] == "PUT" for c in calls) == 20


def test_a_refused_picture_and_an_error_are_told():
    for paints, status in ((lambda *_: b"png", 422), (lambda *_: (_ for _ in ()).throw(painter.PaintError("hết RAM")), 204)):
        http, calls = client(lambda request, calls: httpx.Response(status) if request.method == "PUT" else server(request, calls))
        painter.work_once(http, paints, pause=lambda s: None)
        assert calls[-1][1].endswith("/fail")


def test_the_painter_against_the_real_server(site):
    site.page.post("/api/pictures", json={"prompt": "Mưa", "shape": "tall", "count": 1})
    assert painter.work_once(site.worker, lambda claim, *_: painting(claim["width"], claim["height"]))
    assert site.page.get("/api/pictures").json()["items"][0]["state"] == "pushing"
