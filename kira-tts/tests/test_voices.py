import sqlite3
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

import numpy as np
import pytest
import soundfile as sf

from conftest import KEYS
from fakes import tone
from kira_tts import worker
from kira_tts.store import Store
from test_store import TWO


@pytest.fixture
def clip(tmp_path):
    def make(seconds=5.0, rate=44_100, channels=1, level=0.4, format="WAV"):
        wave = level * np.sin(2 * np.pi * 220 * np.arange(int(rate * seconds)) / rate)
        sf.write(tmp_path / "clip", np.repeat(wave[:, None], channels, axis=1), rate, format=format, subtype="PCM_16")
        return (tmp_path / "clip").read_bytes()
    return make


@pytest.fixture
def flac(tmp_path):
    return tone(tmp_path / "x").read_bytes()


def add(site, content, name="Giọng của Hảo"):
    return site.page.post("/api/voices", content=content, headers={"X-Name": quote(name)})


def names(site):
    return [v["name"] for v in site.page.get("/api/voices").json()]


def test_the_whole_way(site, clip, flac):
    content = clip()
    answer = add(site, content)
    assert answer.status_code == 201
    voice_id = answer.json()["id"]
    assert site.page.get("/api/voices").json() == [{"id": voice_id, "name": "Giọng của Hảo"}]
    assert site.page.get(f"/api/voices/{voice_id}/clip").content == content
    assert site.create(clip=voice_id, voice="").status_code == 201
    asked = []
    assert worker.work_once(site.worker, lambda text, voice: asked.append((text, voice)) or flac)
    assert asked == [("Xin chào.", content)]
    (job,) = site.jobs()
    assert (job["voice"], job["state"]) == ("Giọng của Hảo", "pushing")


def test_an_old_worker_is_never_asked(site, clip):
    voice_id = add(site, clip()).json()["id"]
    site.create("Bằng giọng riêng.", clip=voice_id, voice="")
    site.create("Bằng giọng có sẵn.")
    old = site.worker.post("/worker/claim").json()
    assert old["text"] == "Bằng giọng có sẵn."
    assert site.worker.post("/worker/claim").status_code == 204
    assert site.worker.post("/worker/claim?clips=1").json()["clip"] == voice_id


@pytest.mark.parametrize(("more", "why"), [
    ({"seconds": 2}, "3 giây"), ({"seconds": 12}, "9 giây"), ({"level": 0}, "không có tiếng"), ({"channels": 2}, "không đọc được"),
    ({"format": "FLAC"}, "không đọc được")])
def test_clips_that_are_no_use(site, clip, tmp_path, more, why):
    answer = add(site, clip(**more))
    assert answer.status_code == 422 and why in answer.json()["message"]
    assert names(site) == [] and not [f for f in (tmp_path / "voices").rglob("*") if f.is_file()]


def test_rubbish_is_refused(site):
    assert add(site, b"not audio").status_code == 422


@pytest.mark.parametrize("name", ["", "  ", "...", "mai anh", "GIỌNG CỦA HẢO", "x" * 61])
def test_names(site, clip, tmp_path, name):
    add(site, clip())
    assert add(site, clip(), name).status_code == 422
    assert names(site) == ["Giọng của Hảo"]
    assert len([f for f in (tmp_path / "voices").rglob("*") if f.is_file()]) == 1


def test_deleting(site, clip, flac, tmp_path):
    voice_id = add(site, clip()).json()["id"]
    site.create(TWO, clip=voice_id, voice="")
    refused = site.page.delete(f"/api/voices/{voice_id}")
    assert refused.status_code == 409 and "đọc xong" in refused.json()["message"]
    while worker.work_once(site.worker, lambda *_: flac):
        pass
    assert site.page.delete(f"/api/voices/{voice_id}").status_code == 204
    assert names(site) == [] and not [f for f in (tmp_path / "voices").rglob("*") if f.is_file()]
    assert site.page.delete(f"/api/voices/{voice_id}").status_code == 404
    assert site.create(clip=voice_id, voice="").status_code == 422
    assert site.jobs()[0]["voice"] == "Giọng của Hảo"


def test_reading_with_a_deleted_voice_says_so(site, clip):
    voice_id = add(site, clip()).json()["id"]
    site.create(clip=voice_id, voice="")
    site.store.remove_voice(voice_id, force=True)
    for _ in range(3):
        assert worker.work_once(site.worker, None)
    assert "giọng này đã xoá" in site.jobs()[0]["error"]


def test_who_may_do_what(site, clip):
    content = clip()
    voice_id = add(site, content).json()["id"]
    assert site.visitor().get(f"/api/voices/{voice_id}/clip").status_code == 401
    assert site.visitor().get(f"/worker/voices/{voice_id}").status_code == 401
    assert site.page.post("/api/voices", content=content, headers={"X-Name": "B", "X-Kira-Tts": ""}).status_code == 403
    assert site.page.delete(f"/api/voices/{voice_id}", headers={"X-Kira-Tts": ""}).status_code == 403
    assert site.worker.get("/worker/voices/khong-co").status_code == 404
    assert site.page.get("/api/voices/khong-co/clip").status_code == 404


def test_a_database_from_before(tmp_path):
    db = sqlite3.connect(tmp_path / "old.db")
    db.executescript("""create table jobs (id text primary key, title text not null, voice text not null, text text not null,
        hub_path text not null, created_at real not null, seconds real, error text, failed integer not null default 0,
        push_started integer not null default 0, pushed integer not null default 0, deleting integer not null default 0,
        attempts integer not null default 0, next_at real not null default 0);
        insert into jobs (id, title, voice, text, hub_path, created_at) values ('a', 'A', 'Mai Anh', 'x', 'p', 1);
        create table segments (id integer primary key autoincrement, job_id text not null references jobs on delete cascade,
        idx integer not null, text text not null, gap real not null, done integer not null default 0, lease text, until real,
        errors integer not null default 0, expiries integer not null default 0, unique (job_id, idx));
        insert into segments (job_id, idx, text, gap) values ('a', 0, 'x', 0);""")
    db.close()
    for _ in range(2):
        store = Store(tmp_path / "old.db")
    assert store.claim("old worker").clip is None


def test_the_copied_voice_is_worked_out_one_at_a_time(clip):
    class Tts:
        def __init__(self):
            self.engine, self.busy = self, threading.Lock()
            self.denoiser, self._sess_codec_enc, self.copied = None, None, 0

        def _load_denoiser(self):
            return "loaded"

        def encode_reference(self, path):
            assert self.busy.acquire(blocking=False), "two at once"
            assert self.denoiser and sf.info(path).duration == 5
            self._sess_codec_enc, self.copied = "loaded", self.copied + 1
            time.sleep(0.05)
            self.busy.release()
            return "emb", "codes"

        def infer(self, text, voice):
            self.voice = voice
            return np.zeros(48_000, "float32")
    tts = Tts()
    read = worker.reader(tts)
    assert read("Xin chào.", clip())[:4] == b"fLaC" and tts.voice == {"speaker_emb": "emb", "codes": "codes"}
    assert tts.denoiser is tts._sess_codec_enc is None  # 900 MB that only copying needs
    content = clip()
    with ThreadPoolExecutor(3) as readers:
        assert all(readers.map(lambda _: read("Xin chào.", content), range(3)))
    assert tts.copied == 1  # once for a voice, not once for a segment
    other = clip(level=0.2)
    read("Xin chào.", other)
    assert tts.copied == 2
    read("Xin chào.", "Mai Anh")
    assert tts.voice == "Mai Anh"


def test_nothing_private_in_the_log(site, clip, caplog):
    caplog.set_level("DEBUG")
    add(site, clip())
    said = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("kira_tts"))
    assert "Hảo" not in said and KEYS["kira-24gb"] not in said
