import logging

import pytest

from conftest import KEYS, PASSWORD
from fakes import tone
from kira_tts.app import MAX_UPLOAD, read_keys
from kira_tts.hub import HubError
from test_store import TWO


@pytest.fixture
def flac(tmp_path):
    return tone(tmp_path / "x").read_bytes()


def read_all(site, flac):
    while (claim := site.worker.post("/worker/claim")).status_code == 200:
        assert site.worker.put(f"/worker/segments/{claim.json()['segment_id']}/audio", content=flac).status_code == 204


def test_whole_path_and_quiet_logs(site, flac, caplog):
    caplog.set_level(logging.DEBUG)
    answer = site.create(TWO, title="Chuyện bí mật")
    assert answer.status_code == 201
    job_id = answer.json()["id"]
    assert site.page.get(f"/api/jobs/{job_id}/audio").status_code == 404
    read_all(site, flac)
    site.publisher.tick()
    (job,) = site.jobs()
    assert (job["state"], job["title"], job["done"], job["total"]) == ("done", "Chuyện bí mật", 2, 2)
    url = site.page.get(f"/api/jobs/{job_id}/audio?download=1").json()["url"]
    assert url.startswith("https://cdn.example/audio/2026/12/") and url.endswith("download=1")
    for secret in ("năm mươi ký tự", "bí mật", "bi-mat", KEYS["kira-24gb"]):
        assert secret not in "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("kira_tts"))


def test_worker_routes_need_a_key(site):
    for key in (None, "Bearer wrong", "Bearer ", "Basic abc", "Bearer é"):
        headers = {"Authorization": key.encode()} if key else {}
        for method, path in (("POST", "/worker/claim"), ("POST", "/worker/segments/1/heartbeat"),
                             ("POST", "/worker/segments/1/fail"), ("PUT", "/worker/segments/1/audio")):
            assert site.page.request(method, path, headers=headers).status_code == 401


def test_without_the_password_there_is_only_the_login_page(site):
    visitor = site.visitor()
    for path in ("/", "/index.html", "/pictures.html"):
        answer = visitor.get(path)
        assert (answer.status_code, answer.headers["location"]) == (303, "/login")
    for path in ("/api/jobs", "/app.js", "/voices.json", "/voices/adam.mp3", "/login.html", "/worker/../app.js", "/worker/..%2fvoices.json"):
        assert visitor.get(path).status_code == 401, path
    assert visitor.post("/api/jobs", json={"text": "Chào", "voice": "Adam"}).status_code == 401
    assert "Mật khẩu" in visitor.get("/login").text
    for path in ("/style.css", "/login.css", "/login.js"):
        assert visitor.get(path).status_code == 200, path


def test_signing_in_and_out(site):
    visitor = site.visitor()
    answer = visitor.post("/api/login", json={"password": "không phải đâu"})
    assert (answer.status_code, answer.json()["message"]) == (403, "Sai mật khẩu. Thử lại.")
    assert "set-cookie" not in answer.headers
    answer = visitor.post("/api/login", json={"password": PASSWORD})
    assert answer.status_code == 204
    for part in ("__Host-kira-tts=", "HttpOnly", "Secure", "samesite=lax", "Path=/", "Max-Age=2592000"):
        assert part.lower() in answer.headers["set-cookie"].lower()
    assert visitor.get("/").status_code == 200
    assert visitor.get("/login").headers["location"] == "/"
    assert visitor.post("/api/logout").status_code == 204
    assert visitor.get("/api/jobs").status_code == 401


def test_waiting_after_many_wrong_passwords(site):
    visitor = site.visitor()
    for _ in range(10):
        visitor.post("/api/login", json={"password": "không phải đâu"})
    answer = visitor.post("/api/login", json={"password": PASSWORD})
    assert (answer.status_code, answer.json()["message"]) == (429, "Sai quá nhiều lần. Chờ 15 phút rồi thử lại.")
    assert site.page.get("/api/jobs").status_code == 200


def test_another_site_cannot_sign_in(site):
    answer = site.visitor().post("/api/login", json={"password": PASSWORD}, headers={"X-Kira-Tts": ""})
    assert answer.status_code == 403 and "set-cookie" not in answer.headers


def test_the_password_stays_out_of_the_logs(site, caplog):
    caplog.set_level(logging.DEBUG)
    for word in (PASSWORD, "không phải đâu"):
        site.visitor().post("/api/login", json={"password": word})
        assert word not in "\n".join(r.getMessage() for r in caplog.records)


def test_workers_on_the_page(site):
    site.worker.post("/worker/claim")
    site.clock.now += 59
    workers = site.page.get("/api/jobs").json()["workers"]
    assert workers == [{"name": "kira-24gb", "online": True, "last_seen": site.clock.now - 59},
                       {"name": "Kira VPS", "online": False, "last_seen": None}]
    site.clock.now += 2
    assert not site.page.get("/api/jobs").json()["workers"][0]["online"]


def test_uploading_twice_is_fine(site, flac):
    site.create()
    path = f"/worker/segments/{site.worker.post('/worker/claim').json()['segment_id']}/audio"
    assert site.worker.put(path, content=flac).status_code == 204
    assert site.worker.put(path, content=flac).status_code == 204
    assert site.worker.put("/worker/segments/999/audio", content=flac).status_code == 204


def test_bad_uploads(site, tmp_path):
    site.create()
    path = f"/worker/segments/{site.worker.post('/worker/claim').json()['segment_id']}/audio"
    assert site.worker.put(path, content=b"not audio").status_code == 422
    assert site.worker.put(path, content=(b"x" * 2**20 for _ in range(MAX_UPLOAD // 2**20 + 1))).status_code == 413
    assert site.jobs()[0]["done"] == 0
    assert not [f for f in (tmp_path / "jobs").rglob("*") if f.is_file()]


def test_heartbeat_and_failure(site):
    job_id = site.create().json()["id"]
    claim = site.worker.post("/worker/claim").json()
    path, lease = f"/worker/segments/{claim['segment_id']}", {"lease": claim["lease"]}
    assert (claim["text"], claim["voice"]) == ("Xin chào.", "Mai Anh")
    assert site.worker.post("/worker/claim").status_code == 204
    assert site.worker.post(path + "/heartbeat", json=lease).status_code == 204
    assert site.worker.post(path + "/fail", json=lease | {"reason": "hết RAM"}).status_code == 204
    assert site.worker.post(path + "/heartbeat", json=lease).status_code == 410
    assert site.page.delete(f"/api/jobs/{job_id}").status_code == 204
    assert site.page.delete("/api/jobs/khong-co").status_code == 404


def test_page_writes_need_the_header(site):
    job_id = site.create().json()["id"]
    bare = {"X-Kira-Tts": ""}
    assert site.page.post("/api/jobs", json={"text": "a", "voice": "Adam"}, headers=bare).status_code == 403
    assert site.page.delete(f"/api/jobs/{job_id}", headers=bare).status_code == 403
    assert site.page.post(f"/api/jobs/{job_id}/retry", headers=bare).status_code == 403
    assert len(site.jobs()) == 1


@pytest.mark.parametrize(("body", "message"), [
    ({"text": "Chào", "voice": "Ai đó"}, "Không có giọng này."),
    ({"text": "...", "voice": "Adam"}, "Chưa có chữ nào để đọc."),
    ({"text": "a" * 10_001, "voice": "Adam"}, "Bài dài 10.001 ký tự, tối đa 10.000."),
    ({"voice": "Adam"}, "Yêu cầu không hợp lệ.")])
def test_refusals_say_why(site, body, message):
    answer = site.page.post("/api/jobs", json=body)
    assert (answer.status_code, answer.json()["message"]) == (422, message)


def test_titles(site):
    for title in (None, "  ", "🙂"):
        site.create("Câu đầu. Câu sau.", title=title)
        assert site.jobs()[0]["title"] == "Câu đầu."
    site.create(title="<b>Đậm</b>\n" + "x" * 500)
    assert site.jobs()[0]["title"].startswith("<b>Đậm</b> xxx") and len(site.jobs()[0]["title"]) <= 200


def test_hugging_face_away_when_listening(site, flac):
    job_id = site.create().json()["id"]
    read_all(site, flac)
    site.publisher.tick()
    site.hub.error = HubError("Hugging Face đang lỗi.", permanent=False)
    answer = site.page.get(f"/api/jobs/{job_id}/audio")
    assert (answer.status_code, answer.json()["message"]) == (503, "Hugging Face đang lỗi.")


def test_retry(site):
    job_id = site.create().json()["id"]
    assert site.page.post(f"/api/jobs/{job_id}/retry").status_code == 404
    for _ in range(3):
        claim = site.worker.post("/worker/claim").json()
        site.worker.post(f"/worker/segments/{claim['segment_id']}/fail", json={"lease": claim["lease"], "reason": "x"})
    assert site.jobs()[0]["state"] == "error"
    assert site.page.post(f"/api/jobs/{job_id}/retry").status_code == 204
    assert site.jobs()[0]["state"] == "waiting"


def test_every_voice_has_its_sample(site):
    voices = site.page.get("/voices.json").json()
    assert len(voices) == 25
    for voice in voices:
        assert site.page.get(f"/voices/{voice['sample']}.mp3").status_code == 200, voice["name"]


def test_keys_from_the_environment():
    assert read_keys(f"kira-24gb={'a' * 32}, Kira VPS={'b' * 32}") == {"kira-24gb": "a" * 32, "Kira VPS": "b" * 32}
    for bad in ("", "x=short", f"a={'a' * 32},b={'a' * 32}", "a" * 40):
        with pytest.raises(ValueError):
            read_keys(bad)
