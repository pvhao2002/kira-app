import io
import logging

import pytest
from PIL import Image

from conftest import KEYS
from fakes import painting
from kira_tts.hub import HubError
from kira_tts.pictures import STEPS

WORDS = "Quán cà phê phố cổ, trời mưa"


def ask(site, **more):
    return site.page.post("/api/pictures", json={"prompt": WORDS, "shape": "square", "count": 1} | more)


def items(site):
    return site.page.get("/api/pictures").json()["items"]


def paint(site, png=None):
    claim = site.worker.post("/worker/pictures/claim").json()
    path = f"/worker/pictures/{claim['id']}"
    return path, claim, site.worker.put(path + "/image", content=png or painting(claim["width"], claim["height"]))


def test_whole_path_and_quiet_logs(site, caplog):
    caplog.set_level(logging.DEBUG)
    answer = ask(site, shape="wide")
    assert answer.status_code == 201
    picture_id, = answer.json()["ids"]
    assert site.page.get(f"/api/pictures/{picture_id}/preview").status_code == 404
    path, claim, sent = paint(site)
    assert sent.status_code == 204
    assert (claim["prompt"], claim["width"], claim["height"]) == (WORDS, 1344, 768)
    assert site.page.get(f"/api/pictures/{picture_id}/image").status_code == 404
    site.picture_publisher.tick()
    (picture,) = items(site)
    assert (picture["state"], picture["painted"]) == ("done", True)
    name, = [n for n in site.hub.files if n.endswith(".png")]
    assert name.startswith("image/2026/12/") and site.hub.files[name.replace(".png", ".txt")] == WORDS.encode()
    assert name in site.page.get(f"/api/pictures/{picture_id}/image?download=1").json()["url"]
    preview = site.page.get(f"/api/pictures/{picture_id}/preview")
    assert preview.headers["content-type"] == "image/jpeg"
    assert Image.open(io.BytesIO(preview.content)).size == (640, 366)
    for secret in ("cà phê", "ca-phe", KEYS["kira-24gb"]):
        assert secret not in "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("kira_tts"))


def test_progress(site):
    ask(site)
    claim = site.worker.post("/worker/pictures/claim").json()
    path = f"/worker/pictures/{claim['id']}/heartbeat"
    assert site.worker.post(path, json={"lease": claim["lease"], "step": 3}).status_code == 204
    (picture,) = items(site)
    assert (picture["state"], picture["painter"], picture["step"], picture["steps"]) == ("painting", "kira-24gb", 3, STEPS)
    assert site.page.delete(f"/api/pictures/{claim['id']}").status_code == 204
    assert site.worker.post(path, json={"lease": claim["lease"], "step": 4}).status_code == 410


def test_a_painter_is_not_a_reader(site):
    site.worker.post("/worker/pictures/claim")
    page = site.page.get("/api/pictures").json()
    assert page["workers"][0] == {"name": "kira-24gb", "online": True, "last_seen": site.clock.now}
    assert not any(w["online"] for w in site.page.get("/api/jobs").json()["workers"])


def test_painter_routes_need_a_key(site):
    for method, path in (("POST", "claim"), ("POST", "x/heartbeat"), ("POST", "x/fail"), ("PUT", "x/image")):
        assert site.page.request(method, f"/worker/pictures/{path}").status_code == 401


def test_pictures_need_the_login(site):
    visitor = site.visitor()
    for path in ("/pictures.js", "/pictures.css", "/voices.js", "/voice-list.js", "/videos.js", "/videos.css", "/common.js", "/api/videos",
                 "/api/videos/x/file", "/api/pictures", "/api/pictures/x/preview"):
        assert visitor.get(path).status_code == 401, path


@pytest.mark.parametrize("png", [b"not a picture", b"", painting(64, 64), painting(1024, 1024, "JPEG"), painting(1024, 1024)[:-4000]])
def test_bad_pictures(site, tmp_path, png):
    ask(site)
    assert paint(site, png or b" ")[2].status_code == 422
    assert not items(site)[0]["painted"]
    assert not [f for d in ("pictures", "previews") for f in (tmp_path / d).rglob("*") if f.is_file()]


def test_sending_twice_is_fine(site):
    ask(site)
    path, claim, first = paint(site)
    again = site.worker.put(path + "/image", content=painting(1024, 1024))
    assert (first.status_code, again.status_code) == (204, 204)
    assert site.worker.put("/worker/pictures/khong-co/image", content=b"x").status_code == 204


def test_failure_and_retry(site):
    ask(site)
    for _ in range(3):
        claim = site.worker.post("/worker/pictures/claim").json()
        site.worker.post(f"/worker/pictures/{claim['id']}/fail", json={"lease": claim["lease"], "reason": "hết RAM"})
    (picture,) = items(site)
    assert (picture["state"], picture["error"]) == ("error", "Vẽ bị lỗi: hết RAM")
    assert site.page.post(f"/api/pictures/{picture['id']}/retry").status_code == 204
    assert items(site)[0]["state"] == "waiting"


def test_again(site):
    picture_id, = ask(site).json()["ids"]
    assert site.page.post(f"/api/pictures/{picture_id}/again").status_code == 201
    assert [p["prompt"] for p in items(site)] == [WORDS, WORDS]
    assert site.page.post("/api/pictures/khong-co/again").status_code == 404


@pytest.mark.parametrize(("more", "message"), [
    ({"prompt": "..."}, "Chưa có mô tả nào để vẽ."), ({"shape": "round"}, "Yêu cầu không hợp lệ."),
    ({"count": 0}, "Yêu cầu không hợp lệ."), ({"count": 5}, "Yêu cầu không hợp lệ.")])
def test_refusals_say_why(site, more, message):
    answer = ask(site, **more)
    assert (answer.status_code, answer.json()["message"]) == (422, message)


def test_page_writes_need_the_header(site):
    picture_id, = ask(site).json()["ids"]
    bare = {"X-Kira-Tts": ""}
    for method, path in (("POST", ""), ("DELETE", f"/{picture_id}"), ("POST", f"/{picture_id}/again"), ("POST", f"/{picture_id}/retry")):
        assert site.page.request(method, "/api/pictures" + path, headers=bare, json={}).status_code in (403, 422)
    assert len(items(site)) == 1


def test_deleting_takes_everything_away(site, tmp_path):
    picture_id, = ask(site).json()["ids"]
    paint(site)
    site.picture_publisher.tick()
    assert site.hub.files
    site.page.delete(f"/api/pictures/{picture_id}")
    site.picture_publisher.tick()
    assert not site.hub.files and not items(site)
    assert not [f for d in ("pictures", "previews") for f in (tmp_path / d).rglob("*") if f.is_file()]


def test_pushing_again_after_hugging_face_was_away(site):
    ask(site)
    paint(site)
    site.hub.error = HubError("Hugging Face đang lỗi.", permanent=False)
    site.picture_publisher.tick()
    (picture,) = items(site)
    assert (picture["state"], picture["error"]) == ("pushing", "Hugging Face đang lỗi.")
    site.hub.error, site.clock.now = None, site.clock.now + 61
    site.picture_publisher.tick()
    assert items(site)[0]["state"] == "done"


def test_a_file_lost_in_a_power_cut_is_painted_again(site, tmp_path):
    ask(site)
    paint(site)
    for file in (tmp_path / "pictures").rglob("*.png"):
        file.write_bytes(b"")
    site.picture_publisher.tick()
    assert items(site)[0]["state"] == "waiting" and not site.hub.files


def test_deleted_while_it_was_on_its_way(site, tmp_path, monkeypatch):
    picture_id, = ask(site).json()["ids"]
    claim = site.worker.post("/worker/pictures/claim").json()
    site.page.delete(f"/api/pictures/{picture_id}")
    site.picture_publisher.tick()
    monkeypatch.setattr(site.pictures, "wanted", lambda _: (1024, 1024))  # what the server saw just before
    assert site.worker.put(f"/worker/pictures/{claim['id']}/image", content=painting(1024, 1024)).status_code == 204
    assert not [f for d in ("pictures", "previews") for f in (tmp_path / d).rglob("*") if f.is_file()]
