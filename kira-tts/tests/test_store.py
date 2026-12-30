import pytest

from kira_tts.store import Store

PARAGRAPH = ("Câu này dài đúng năm mươi ký tự để dễ đếm số lượng. " * 12).strip()
TWO = PARAGRAPH + "\n\n" + PARAGRAPH


class Clock:
    now = 1_798_600_000.0  # 2026-12-30

    def __call__(self):
        return self.now


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def store(tmp_path, clock):
    return Store(tmp_path / "tts.db", clock)


def job(store, job_id):
    return next(j for j in store.list_jobs(0)[0] if j["id"] == job_id)


def read_all(store, worker="w"):
    while claim := store.claim(worker):
        store.complete(claim.segment_id)


def test_oldest_job_first_then_segment_order(store, clock):
    a = store.create_job("A", "Mai Anh", TWO)
    clock.now += 1
    b = store.create_job("B", "Adam", TWO)
    claims = [store.claim("w") for _ in range(4)]
    assert [store.segment_path(c.segment_id) for c in claims] == [(a, 0), (a, 1), (b, 0), (b, 1)]
    assert (claims[0].voice, claims[0].text) == ("Mai Anh", PARAGRAPH)
    assert store.claim("w") is None


def test_states_and_progress_on_the_page(store):
    a = store.create_job("A", "Mai Anh", TWO)
    assert (job(store, a)["state"], job(store, a)["total"]) == ("waiting", 2)
    claim = store.claim("w")
    assert job(store, a)["state"] == "reading"
    store.complete(claim.segment_id)
    assert (job(store, a)["state"], job(store, a)["done"]) == ("reading", 1)
    read_all(store)
    assert job(store, a)["state"] == "pushing"
    store.push_started([a])
    store.set_seconds(a, 80.5)
    store.push_done([a])
    assert (job(store, a)["state"], job(store, a)["seconds"]) == ("done", 80.5)


def test_expired_lease_goes_to_another_worker(store, clock):
    store.create_job("A", "Mai Anh", PARAGRAPH)
    first = store.claim("one")
    clock.now += 119
    store.expire_leases()
    assert store.claim("two") is None
    clock.now += 2
    store.expire_leases()
    second = store.claim("two")
    assert second.segment_id == first.segment_id and second.lease != first.lease
    assert not store.heartbeat(first.segment_id, first.lease)
    assert store.heartbeat(second.segment_id, second.lease)


def test_heartbeat_extends(store, clock):
    store.create_job("A", "Mai Anh", PARAGRAPH)
    claim = store.claim("one")
    for _ in range(2):
        clock.now += 90
        assert store.heartbeat(claim.segment_id, claim.lease)
    clock.now += 110
    store.expire_leases()
    assert store.claim("two") is None


def test_three_read_errors_fail_the_job(store):
    a = store.create_job("A", "Mai Anh", TWO)
    for n in range(3):
        assert job(store, a)["state"] != "error"
        claim = store.claim("w")
        assert store.segment_path(claim.segment_id) == (a, 0)
        store.fail(claim.segment_id, claim.lease, "hết RAM")
    assert job(store, a)["state"] == "error" and "hết RAM" in job(store, a)["error"]
    assert store.claim("w") is None


def test_ten_expiries_fail_the_job_but_nine_do_not(store, clock):
    a = store.create_job("A", "Mai Anh", PARAGRAPH)
    for n in range(10):
        assert job(store, a)["state"] != "error"
        assert store.claim("w")
        clock.now += 121
        store.expire_leases()
    assert job(store, a)["error"] == "Máy đọc liên tục mất kết nối."


def test_restart_does_not_count_as_expiry(store, clock, tmp_path):
    store.create_job("A", "Mai Anh", PARAGRAPH)
    claim = store.claim("one")
    clock.now += 600
    again = Store(tmp_path / "tts.db", clock)
    again.extend_leases()
    again.expire_leases()
    assert again.claim("two") is None
    assert again.heartbeat(claim.segment_id, claim.lease)


def test_late_result_is_accepted_and_second_is_ignored(store, clock):
    a = store.create_job("A", "Mai Anh", PARAGRAPH)
    late = store.claim("one")
    clock.now += 121
    store.expire_leases()
    other = store.claim("two")
    assert store.segment_path(late.segment_id) == (a, 0)
    store.complete(late.segment_id)
    assert store.segment_path(other.segment_id) is None
    store.fail(other.segment_id, other.lease, "muộn rồi")
    store.complete(other.segment_id)
    assert job(store, a)["state"] == "pushing"


def test_stale_failure_does_not_take_the_segment_from_its_new_reader(store, clock):
    store.create_job("A", "Mai Anh", PARAGRAPH)
    old = store.claim("one")
    clock.now += 121
    store.expire_leases()
    new = store.claim("two")
    store.fail(old.segment_id, old.lease, "x")
    assert store.heartbeat(new.segment_id, new.lease)


def test_retry_after_a_read_error_reads_only_what_is_missing(store):
    a = store.create_job("A", "Mai Anh", TWO)
    store.complete(store.claim("w").segment_id)
    for _ in range(3):
        claim = store.claim("w")
        store.fail(claim.segment_id, claim.lease, "x")
    assert store.retry(a)
    assert job(store, a)["error"] is None
    assert store.segment_path(store.claim("w").segment_id) == (a, 1)
    assert store.claim("w") is None


def test_retry_after_a_push_error_only_pushes(store):
    a = store.create_job("A", "Mai Anh", TWO)
    read_all(store)
    store.push_failed([a], "sai token", permanent=True)
    assert (job(store, a)["state"], job(store, a)["error"]) == ("error", "sai token")
    assert store.to_push() == []
    assert store.retry(a)
    assert [j["id"] for j in store.to_push()] == [a]
    assert store.claim("w") is None


def test_retry_is_only_for_errors(store):
    a = store.create_job("A", "Mai Anh", TWO)
    assert not store.retry(a) and not store.retry("khong-co")


def test_push_backoff(store, clock):
    a = store.create_job("A", "Mai Anh", PARAGRAPH)
    read_all(store)
    for wait in (60, 300, 1800):
        assert store.to_push()
        store.push_failed([a], "mạng lỗi", permanent=False)
        assert job(store, a)["state"] == "pushing" and job(store, a)["error"] == "mạng lỗi"
        clock.now += wait - 1
        assert not store.to_push()
        clock.now += 1
    store.push_failed([a], "mạng lỗi", permanent=False)
    assert job(store, a)["state"] == "error"


def test_what_is_pushed(store):
    a = store.create_job("Đường về nhà", "Mai Anh", TWO)
    read_all(store)
    (item,) = store.to_push()
    assert item["hub_path"] == f"audio/2026/12/{a}-duong-ve-nha.mp3"
    assert item["text"] == TWO and item["gaps"] == [0.6, 0]


def test_deleting_hides_from_workers(store):
    a = store.create_job("A", "Mai Anh", TWO)
    claim = store.claim("w")
    assert store.request_delete(a)
    assert store.claim("w") is None
    assert not store.heartbeat(claim.segment_id, claim.lease)
    assert store.segment_path(claim.segment_id) is None
    assert job(store, a)["state"] == "deleting"
    assert store.to_delete() == [{"id": a, "hub_path": None}]
    store.remove(a)
    assert store.list_jobs(0) == ([], 0)
    assert not store.request_delete(a)


def test_deleting_a_pushed_job_names_its_file(store, clock):
    a = store.create_job("A", "Mai Anh", PARAGRAPH)
    read_all(store)
    store.push_started([a])
    store.request_delete(a)
    assert store.to_push() == []
    assert store.to_delete()[0]["hub_path"].endswith(f"{a}-a.mp3")
    store.delete_failed(a, "mạng lỗi")
    assert store.to_delete() == []
    clock.now += 60
    assert store.to_delete()


def test_newest_first_in_pages(store, clock):
    ids = []
    for n in range(23):
        ids.append(store.create_job(str(n), "Adam", "Chữ."))
        clock.now += 1
    page, total = store.list_jobs(0)
    assert total == 23 and [j["id"] for j in page] == ids[:2:-1]
    assert [j["id"] for j in store.list_jobs(1)[0]] == ids[2::-1]


def test_last_seen(store, clock):
    store.seen("kira-app")
    clock.now += 5
    store.seen("kira-app")
    assert store.last_seen() == {"kira-app": clock.now}


def test_asking_for_work_takes_back_expired_segments(store, clock):
    store.create_job("A", "Mai Anh", PARAGRAPH)
    store.claim("one")
    clock.now += 121
    assert store.claim("two")  # without the background round, which may be busy with a slow push


def test_a_delete_that_cannot_happen_yet_says_why(store):
    a = store.create_job("A", "Mai Anh", PARAGRAPH)
    read_all(store)
    store.push_failed([a], "lỗi cũ", permanent=True)
    store.request_delete(a)
    assert job(store, a)["error"] is None
    store.delete_failed(a, "sai token")
    assert (job(store, a)["state"], job(store, a)["error"]) == ("deleting", "sai token")


def test_a_failed_push_does_not_put_off_a_delete(store):
    a = store.create_job("A", "Mai Anh", PARAGRAPH)
    read_all(store)
    store.push_started([a])
    store.request_delete(a)
    store.push_failed([a], "mạng lỗi", permanent=False)
    assert store.to_delete()
