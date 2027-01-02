import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from studio import comfy
from studio.comfy import Engine, Stopped, old_torch

FAKE = '''
import json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
at = lambda name: sys.argv[sys.argv.index(name) + 1]
tasks = {}
class H(BaseHTTPRequestHandler):
    def say(self, code, data):
        body = json.dumps(data).encode(); self.send_response(code); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path == "/system_stats": return self.say(200, {})
        name = self.path.rsplit("/", 1)[1]; what = tasks[name]
        if what == "dies": import os; os._exit(9)
        if what == "fails": return self.say(200, {name: {"status": {"messages": [["execution_error", {"exception_type": "torch.OutOfMemoryError", "exception_message": "x"}]]}, "outputs": {}}})
        (Path(at("--output-directory")) / f"{what}.png").write_text(at("--port"))
        self.say(200, {name: {"status": {"messages": []}, "outputs": {"out": {"images": [{"filename": f"{what}.png", "subfolder": "", "type": "output"}]}}}})
    def do_POST(self):
        what = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["prompt"]["what"]
        if what == "refused": return self.say(400, {"error": "no such node"})
        tasks[f"t{len(tasks)}"] = what; self.say(200, {"prompt_id": f"t{len(tasks) - 1}"})
if "broken" in sys.argv: sys.exit("không có torch")
ThreadingHTTPServer(("127.0.0.1", int(at("--port"))), H).serve_forever()
'''


@pytest.fixture
def engine(tmp_path):
    (tmp_path / "ComfyUI").mkdir()
    (tmp_path / "ComfyUI/main.py").write_text(FAKE)
    made = Engine(tmp_path, 2, python=sys.executable)
    yield made
    made.stop()


def test_work_is_shared_between_the_cards(engine):
    found = {}
    def done(n, files):
        assert threading.current_thread() is threading.main_thread()
        found[n] = files[0]
    engine.run([{"what": f"w{n}"} for n in range(8)], done, lambda text: None)
    assert [found[n].name for n in range(8)] == [f"w{n}.png" for n in range(8)]
    assert len({f.read_text() for f in found.values()}) == 2


@pytest.mark.parametrize("what,says", [("fails", "hết bộ nhớ"), ("refused", "no such node"), ("dies", "tắt giữa chừng")])
def test_trouble_is_told_and_the_next_run_works(engine, what, says):
    with pytest.raises(Stopped, match=says):
        engine.run([{"what": what}, {"what": "a"}], lambda n, files: None, lambda text: None)
    found = []
    engine.run([{"what": "b"}], lambda n, files: found.extend(files), lambda text: None)
    assert found[0].name == "b.png"


def test_other_models_get_a_fresh_start(engine, monkeypatch):
    monkeypatch.setattr(comfy, "_download", lambda *a: None)
    monkeypatch.setattr(comfy.shutil, "disk_usage", lambda path: type("Disk", (), {"free": 500e9}))
    go = lambda: engine.run([{"what": "a"}], lambda n, files: None, lambda text: None)
    seen = []
    for models in (comfy.PAINTER, comfy.PAINTER, comfy.FAST):
        engine.need(models, say=lambda text: None)
        go()
        seen.append({p.pid for p in engine.running.values()})
    assert seen[0] == seen[1] and not seen[1] & seen[2]


def test_it_says_why_it_does_not_start(engine):
    engine.options = ("broken",)
    with pytest.raises(Stopped, match="không có torch"):
        engine.run([{"what": "a"}], lambda n, files: None, lambda text: None)


def test_old_files_make_room(engine, monkeypatch):
    for name in [*comfy.WRITER, *comfy.PAINTER]:
        (engine.models / name).parent.mkdir(parents=True, exist_ok=True)
        (engine.models / name).touch()
    free = iter([10e9, 10e9, 60e9, 60e9, 60e9, 60e9])
    monkeypatch.setattr(comfy.shutil, "disk_usage", lambda path: type("Disk", (), {"free": next(free)}))
    got = []
    monkeypatch.setattr(comfy, "_download", lambda repository, path, to: got.append(to.name))
    engine.need(comfy.PAINTER, comfy.FINE, say=lambda text: None)
    assert not any((engine.models / name).exists() for name in comfy.WRITER) and all((engine.models / name).exists() for name in comfy.PAINTER)
    assert len(got) == len(comfy.FINE)
    monkeypatch.setattr(comfy.shutil, "disk_usage", lambda path: type("Disk", (), {"free": 3e9}))
    with pytest.raises(Stopped, match="Ổ đĩa còn 3 GB"):
        engine.need(comfy.FAST, say=lambda text: None)


def test_a_broken_download_goes_on(tmp_path, monkeypatch):
    body, asked = bytes(range(256)) * 400, []

    class Shop(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            asked.append(self.headers.get("Range"))
            start = int((self.headers.get("Range") or "bytes=0-").split("=")[1][:-1])
            self.send_response(206 if start else 200)
            self.send_header("Content-Length", str(len(body) - start))
            self.end_headers()
            self.wfile.write(body[start:] if start else body[:5000])

    shop = ThreadingHTTPServer(("127.0.0.1", 0), Shop)
    threading.Thread(target=shop.serve_forever, daemon=True).start()
    real = comfy.urllib.request.Request
    monkeypatch.setattr(comfy.urllib.request, "Request", lambda url, **k: real(url.replace("https://huggingface.co", f"http://127.0.0.1:{shop.server_port}"), **k))
    monkeypatch.setattr(comfy.time, "sleep", lambda s: None)
    comfy._download("a/b", "c.safetensors", tmp_path / "m/c.safetensors")
    assert (tmp_path / "m/c.safetensors").read_bytes() == body and asked == [None, "bytes=5000-"]
    shop.shutdown()


def test_pytorch_is_only_replaced_when_the_driver_can_run_the_new_one():
    assert old_torch("12.8", "13.0") and old_torch("12.6", "13.2")
    assert not old_torch("12.8", "12.8") and not old_torch("13.0", "13.0") and not old_torch("", "13.0") and not old_torch("12.8", None)


def test_every_link_in_the_workflows_leads_somewhere():
    for graph in (comfy.write_graph("p", "s", ["a", "b"], 1), comfy.paint_graph("p", [], (64, 64), 1, "n"), comfy.paint_graph("p", ["a", "b", "c"], (64, 64), 1, "n"),
                  comfy.fast_graph("p", "a", (64, 64), 5, 1, "n"), comfy.fine_graph("p", "a", (64, 64), 5, 1, "n"), comfy.sharp_graph("a.mp4", 16, "n")):
        json.dumps(graph)
        links = [v[0] for x in graph.values() for v in x["inputs"].values() if isinstance(v, list)]
        assert links and set(links) <= set(graph)


def test_files_in_the_workflows_are_those_that_are_downloaded():
    for models, graph in ((comfy.WRITER, comfy.write_graph("p", "s", [], 1)), (comfy.PAINTER, comfy.paint_graph("p", [], (64, 64), 1, "n")),
                          (comfy.FAST, comfy.fast_graph("p", "a", (64, 64), 5, 1, "n")), (comfy.FINE, comfy.fine_graph("p", "a", (64, 64), 5, 1, "n")),
                          (comfy.SHARPENER, comfy.sharp_graph("a.mp4", 16, "n"))):
        used = {v for x in graph.values() for v in x["inputs"].values() if isinstance(v, str) and v.endswith(".safetensors")}
        assert used == {name.split("/")[1] for name in models}
