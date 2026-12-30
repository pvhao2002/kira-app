import httpx
import huggingface_hub
import numpy as np
import pytest
import soundfile as sf

from fakes import RATE, FakeHub, tone
from kira_tts import publisher as publisher_module
from kira_tts.audio import check_flac, join
from kira_tts.hub import HubError, HuggingFaceHub
from kira_tts.publisher import Publisher
from kira_tts.store import Store
from test_store import TWO, Clock, job


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def store(tmp_path, clock):
    return Store(tmp_path / "tts.db", clock)


@pytest.fixture
def hub():
    return FakeHub()


@pytest.fixture
def publisher(store, hub, tmp_path):
    return Publisher(store, hub, tmp_path)


def finished_job(store, publisher, title="A"):
    job_id = store.create_job(title, "Mai Anh", TWO)
    while claim := store.claim("w"):
        path = publisher.segment_file(*store.segment_path(claim.segment_id))
        path.parent.mkdir(parents=True, exist_ok=True)
        tone(path)
        store.complete(claim.segment_id)
    return job_id


def loudest(wave):
    return np.argmax(np.abs(np.fft.rfft(wave[:, 0] if wave.ndim > 1 else wave))) * RATE / len(wave)


def test_join_order_and_gaps(tmp_path):
    parts = [(tone(tmp_path / f"{h}.flac", h, 1.0), gap) for h, gap in ((200, 0.6), (400, 0.25), (600, 0))]
    out = tmp_path / "out.mp3"
    assert join(parts, out) == pytest.approx(3.85, abs=0.01)
    info = sf.info(out)
    assert (info.format, info.samplerate, info.channels) == ("MP3", 48_000, 1)
    assert info.duration == pytest.approx(3.85, abs=0.1)
    assert out.stat().st_size * 8 / info.duration == pytest.approx(128_000, rel=0.05)
    wave, _ = sf.read(out)
    for start, hertz in ((0, 200), (1.6, 400), (2.85, 600)):
        assert loudest(wave[int((start + 0.2) * RATE): int((start + 0.8) * RATE)]) == pytest.approx(hertz, abs=5)
    assert np.abs(wave[int(1.2 * RATE): int(1.4 * RATE)]).max() < 0.01


def test_check_flac(tmp_path):
    check_flac(tone(tmp_path / "ok"))
    (tmp_path / "text").write_bytes(b"not audio")
    wav = tmp_path / "wav"
    sf.write(wav, np.zeros(RATE), RATE, format="WAV")
    for bad in (tmp_path / "text", wav, tone(tmp_path / "rate", rate=44_100), tone(tmp_path / "stereo", channels=2),
                tone(tmp_path / "short", seconds=0.05)):
        with pytest.raises(ValueError):
            check_flac(bad)


def test_waiting_jobs_go_in_one_commit(store, hub, publisher, tmp_path):
    a, b = finished_job(store, publisher, "Một"), finished_job(store, publisher, "Hai")
    publisher.tick()
    assert len(hub.pushes) == 1
    assert hub.pushes[0] == sorted(f"audio/2026/12/{i}-{s}.{e}" for i, s in ((a, "mot"), (b, "hai")) for e in ("mp3", "txt"))
    assert hub.files[f"audio/2026/12/{a}-mot.txt"].decode() == TWO
    assert job(store, a)["state"] == job(store, b)["state"] == "done"
    assert job(store, a)["seconds"] == pytest.approx(1.6, abs=0.01)
    assert not list((tmp_path / "jobs").iterdir())
    publisher.tick()
    assert len(hub.pushes) == 1


def test_failed_push_keeps_the_mp3_and_only_pushes_again(store, hub, publisher, clock, monkeypatch):
    joins = []
    monkeypatch.setattr(publisher_module, "join", lambda *a: joins.append(1) or join(*a))
    a = finished_job(store, publisher)
    hub.error = HubError("mạng lỗi", permanent=False)
    publisher.tick()
    assert job(store, a)["state"] == "pushing"
    hub.error = None
    publisher.tick()
    assert not hub.pushes
    clock.now += 60
    publisher.tick()
    assert job(store, a)["state"] == "done" and len(joins) == 1


def test_wrong_token_is_an_error_at_once(store, hub, publisher):
    a = finished_job(store, publisher)
    hub.error = HubError("sai token", permanent=True)
    publisher.tick()
    assert (job(store, a)["state"], job(store, a)["error"]) == ("error", "sai token")


def test_crash_after_commit_leaves_one_copy(store, hub, publisher, tmp_path, monkeypatch):
    a = finished_job(store, publisher)

    def crash(ids):
        raise KeyboardInterrupt
    monkeypatch.setattr(store, "push_done", crash)
    with pytest.raises(KeyboardInterrupt):
        publisher.tick()
    monkeypatch.undo()
    Publisher(store, hub, tmp_path).tick()
    assert job(store, a)["state"] == "done" and len(hub.files) == 2


def test_delete_while_pushing_leaves_nothing(store, hub, publisher):
    a = finished_job(store, publisher)
    hub.during_push = lambda: store.request_delete(a)
    publisher.tick()
    publisher.tick()
    assert hub.files == {} and store.list_jobs(0) == ([], 0)


def test_delete_waits_for_the_hub(store, hub, publisher, clock):
    a = finished_job(store, publisher)
    publisher.tick()
    store.request_delete(a)
    hub.error = HubError("mạng lỗi", permanent=False)
    publisher.tick()
    assert job(store, a)["state"] == "deleting" and len(hub.files) == 2
    hub.error = None
    clock.now += 60
    publisher.tick()
    assert hub.files == {} and store.list_jobs(0) == ([], 0)


def test_delete_before_pushing_does_not_need_the_hub(store, hub, publisher, tmp_path):
    a = finished_job(store, publisher)
    store.request_delete(a)
    hub.error = HubError("mạng lỗi", permanent=False)
    publisher.tick()
    assert store.list_jobs(0) == ([], 0) and not (tmp_path / "jobs" / a).exists()


def test_a_job_that_cannot_be_joined_does_not_stop_the_others(store, hub, publisher, monkeypatch):
    bad, good = finished_job(store, publisher, "Hỏng"), finished_job(store, publisher, "Tốt")

    def full(parts, out):
        if bad in str(out):
            raise OSError("no space left")
        return join(parts, out)
    monkeypatch.setattr(publisher_module, "join", full)
    publisher.tick()
    assert job(store, bad)["state"] == "error" and "ghép" in job(store, bad)["error"]
    assert job(store, good)["state"] == "done"


@pytest.mark.parametrize("damage", [lambda p: p.unlink(), lambda p: p.write_bytes(b"")])
def test_segments_lost_in_a_power_cut_are_read_again(store, publisher, damage):
    a = finished_job(store, publisher)
    damage(publisher.segment_file(a, 1))
    publisher.tick()
    assert (job(store, a)["state"], job(store, a)["done"]) == ("reading", 1)
    claim = store.claim("w")
    assert store.segment_path(claim.segment_id) == (a, 1)
    tone(publisher.segment_file(a, 1))
    store.complete(claim.segment_id)
    publisher.tick()
    assert job(store, a)["state"] == "done"


def test_hugging_face_calls_give_up_after_a_while():
    HuggingFaceHub("me/audio", "secret")
    assert huggingface_hub.get_session().timeout.read == 60


def hub_answering(status, headers=None):
    hub = HuggingFaceHub("me/audio", "secret")
    hub._http = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(status, headers=headers)))
    return hub


def test_link_is_only_a_full_https_address():
    signed = "https://cas-bridge.xethub.hf.co/x?sig=1"
    assert hub_answering(302, {"location": signed}).link("a.mp3", False) == signed
    for status, headers in ((302, {"location": "/api/resolve-cache/x"}), (200, None), (500, None)):
        with pytest.raises(HubError) as error:
            hub_answering(status, headers).link("a.mp3", False)
        assert not error.value.permanent
        assert "thử lại" not in str(error.value)  # the same words are shown once nobody tries again
    for status in (401, 403, 404):
        with pytest.raises(HubError) as error:
            hub_answering(status).link("a.mp3", True)
        assert error.value.permanent
