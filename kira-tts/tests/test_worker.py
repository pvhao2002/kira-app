import threading
import time

import httpx
import numpy as np
import pytest

from fakes import tone
from kira_tts import worker
from test_store import TWO


@pytest.fixture
def flac(tmp_path):
    return tone(tmp_path / "x").read_bytes()


class Flaky:
    """The worker's client, losing the first uploads and counting them."""

    def __init__(self, client, lose=0):
        self._client, self.lose, self.puts = client, lose, 0
        self.post = client.post

    def put(self, *args, **more):
        self.puts += 1
        if self.puts <= self.lose:
            raise httpx.ConnectError("away")
        return self._client.put(*args, **more)


def test_reads_and_sends(site, flac):
    site.create(TWO, voice="Adam")
    asked = []
    while worker.work_once(site.worker, lambda text, voice: asked.append((text, voice)) or flac):
        pass
    assert [f"{t}|{v}" for t, v in asked] == [f"{p}|Adam" for p in TWO.split("\n\n")]
    assert site.jobs()[0]["state"] == "pushing"


def test_nothing_to_do(site):
    assert worker.work_once(site.worker, None) is False


def test_a_reader_that_raises_reports_the_reason_and_goes_on(site, flac):
    def broken(text, voice):
        raise MemoryError("hết RAM")
    site.create()
    for _ in range(3):
        assert worker.work_once(site.worker, broken)
    assert "hết RAM" in site.jobs()[0]["error"]
    site.create()
    assert worker.work_once(site.worker, lambda *_: flac)
    assert site.jobs()[0]["state"] == "pushing"


def test_audio_the_server_refuses_counts_as_a_read_error(site):
    site.create()
    for _ in range(3):
        assert worker.work_once(site.worker, lambda *_: b"broken")
    assert site.jobs()[0]["state"] == "error"


def test_dropped_segment_is_not_sent(site, flac, monkeypatch):
    monkeypatch.setattr(worker, "BEAT_SECONDS", 0.01)
    job_id = site.create().json()["id"]
    client = Flaky(site.worker)

    def read(text, voice):
        site.page.delete(f"/api/jobs/{job_id}")
        time.sleep(0.3)
        return flac
    assert worker.work_once(client, read)
    assert client.puts == 0


def test_a_long_reading_keeps_its_lease(site, flac, monkeypatch):
    monkeypatch.setattr(worker, "BEAT_SECONDS", 0.01)
    site.create()

    def read(text, voice):
        for _ in range(3):
            site.clock.now += 100
            time.sleep(0.2)
            site.store.expire_leases()
            assert site.store.claim("other") is None
        return flac
    assert worker.work_once(site.worker, read)
    assert site.jobs()[0]["state"] == "pushing"


def test_server_away_for_a_moment_keeps_the_audio(site, flac):
    site.create()
    client, waits, reads = Flaky(site.worker, lose=2), [], []
    assert worker.work_once(client, lambda *_: reads.append(1) or flac, pause=waits.append)
    assert (client.puts, waits, len(reads)) == (3, [3, 6], 1)
    assert site.jobs()[0]["state"] == "pushing"


def test_server_away_for_long_gives_the_segment_up(site, flac):
    site.create()
    client, waits = Flaky(site.worker, lose=99), []
    assert worker.work_once(client, lambda *_: flac, pause=waits.append)
    assert client.puts == 10 and max(waits) == 30


def test_readers_work_at_once(site, flac):
    site.create(TWO)
    together, texts = threading.Barrier(2, timeout=5), []

    def read(text, voice):
        together.wait()
        texts.append(text)
        return flac
    threads = [threading.Thread(target=worker.work_once, args=(site.worker, read)) for _ in range(2)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert len(texts) == 2 and site.jobs()[0]["state"] == "pushing"


def test_the_loop_survives_a_server_that_is_away(site):
    stop, tries = threading.Event(), []

    class Away:
        def post(self, *_, **__):
            tries.append(1)
            if len(tries) == 3:
                stop.set()
            raise httpx.ConnectError("away")
    waits = []
    stop_wait, stop.wait = stop.wait, lambda s: waits.append(s)
    worker.run(Away(), None, stop)
    assert waits == [6, 12, 24] and stop_wait(0)


def test_encode():
    assert worker.encode(np.zeros(48_000, "float32"))[:4] == b"fLaC"
    with pytest.raises(ValueError, match="không ra tiếng"):
        worker.encode(np.zeros(0, "float32"))


def test_a_reading_that_never_ends_restarts_the_worker(site, flac, monkeypatch):
    monkeypatch.setattr(worker, "BEAT_SECONDS", 0.01)
    monkeypatch.setattr(worker, "LONGEST_READING", 0.05)
    restarted = threading.Event()
    monkeypatch.setattr(worker.os, "_exit", lambda code: restarted.set())
    site.create()
    assert worker.work_once(site.worker, lambda *_: restarted.wait(5) and flac)
    assert restarted.is_set()
