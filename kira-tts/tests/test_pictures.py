import pytest

from kira_tts.pictures import LEASE_SECONDS, MAX_EXPIRIES, MAX_PAINT_ERRORS, SHAPES, STEPS, Pictures, clean_prompt
from test_store import Clock


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def pictures(tmp_path, clock):
    return Pictures(tmp_path / "pictures.db", clock)


def ask(pictures, count=1, prompt="Quán cà phê phố cổ", shape="square"):
    return pictures.create(prompt, shape, count)


def item(pictures, picture_id):
    return next(p for p in pictures.items(0)[0] if p["id"] == picture_id)


def paint(pictures, clock, painter, seconds):
    claim = pictures.claim(painter)
    clock.now += seconds
    pictures.heartbeat(claim.id, claim.lease, STEPS)
    pictures.complete(claim.id)
    return claim.id


def test_three_pictures_for_three_machines(pictures):
    ids = ask(pictures, 3, shape="wide")
    claims = [pictures.claim(name) for name in ("a", "b", "c")]
    assert [c.id for c in claims] == ids
    assert len({c.seed for c in claims}) == 3
    assert {(c.width, c.height) for c in claims} == {SHAPES["wide"]}
    assert pictures.claim("d") is None


def test_every_shape_fits_the_model():
    for width, height in SHAPES.values():
        assert width % 32 == height % 32 == 0


def test_first_come_first_painted(pictures, clock):
    first, = ask(pictures)
    second, = ask(pictures)
    assert [pictures.claim("a").id, pictures.claim("b").id] == [first, second]


def test_progress_and_time_left(pictures, clock):
    picture_id, = ask(pictures)
    assert item(pictures, picture_id)["state"] == "waiting"
    claim = pictures.claim("kira-24gb")
    painting = item(pictures, picture_id)
    assert (painting["state"], painting["painter"], painting["step"], painting["left"]) == ("painting", "kira-24gb", 0, None)
    clock.now += 600
    assert pictures.heartbeat(claim.id, claim.lease, 2)
    clock.now += 60
    assert pictures.heartbeat(claim.id, claim.lease, 2)
    painting = item(pictures, picture_id)
    assert (painting["step"], painting["left"]) == (2, 300 * (STEPS - 2 + 3) - 60)  # the finish takes as long as three steps
    pictures.complete(claim.id)
    assert item(pictures, picture_id)["state"] == "pushing"


def test_a_slow_machine_leaves_a_single_picture_to_a_faster_idle_one(pictures, clock):
    ask(pictures, 2)
    paint(pictures, clock, "slow", 6000)
    paint(pictures, clock, "fast", 2000)
    one, = ask(pictures)
    assert pictures.claim("slow") is None
    assert pictures.claim("fast").id == one


def test_a_slow_machine_helps_when_there_is_enough_or_the_fast_one_is_busy_or_gone(pictures, clock):
    ask(pictures, 2)
    paint(pictures, clock, "slow", 6000)
    paint(pictures, clock, "fast", 2000)
    ask(pictures, 2)
    assert pictures.claim("slow")
    pictures.claim("fast")
    third, = ask(pictures)
    clock.now += 1
    assert pictures.claim("new").id == third  # never measured: it paints one to find out


def test_a_slow_machine_helps_when_the_fast_one_is_painting(pictures, clock):
    ask(pictures, 2)
    paint(pictures, clock, "slow", 6000)
    paint(pictures, clock, "fast", 2000)
    ask(pictures)
    assert pictures.claim("fast")
    one, = ask(pictures)
    assert pictures.claim("slow").id == one


def test_a_slow_machine_helps_when_the_fast_one_is_off(pictures, clock):
    ask(pictures, 2)
    paint(pictures, clock, "slow", 6000)
    paint(pictures, clock, "fast", 2000)
    one, = ask(pictures)
    clock.now += 61
    assert pictures.claim("slow").id == one


def test_a_silent_machine_loses_the_picture(pictures, clock):
    picture_id, = ask(pictures)
    old = pictures.claim("a")
    clock.now += LEASE_SECONDS + 1
    new = pictures.claim("b")
    assert new.id == picture_id
    assert not pictures.heartbeat(old.id, old.lease, 3)
    assert pictures.heartbeat(new.id, new.lease, 1)
    assert item(pictures, picture_id)["painter"] == "b"


def test_a_machine_that_comes_back_in_time_goes_on(pictures, clock):
    picture_id, = ask(pictures)
    claim = pictures.claim("a")
    clock.now += LEASE_SECONDS + 1
    pictures.expire_leases()
    assert item(pictures, picture_id)["state"] == "waiting"
    assert pictures.heartbeat(claim.id, claim.lease, 5)
    assert item(pictures, picture_id)["painter"] == "a"
    assert pictures.claim("b") is None


def test_a_machine_that_asks_again_has_dropped_its_picture(pictures):
    picture_id, = ask(pictures)
    pictures.claim("a")
    assert pictures.claim("a").id == picture_id


def test_a_machine_that_keeps_falling_over(pictures):
    picture_id, = ask(pictures)
    for _ in range(MAX_EXPIRIES):
        assert pictures.claim("a")
    assert pictures.claim("a") is None
    assert item(pictures, picture_id)["state"] == "error"
    assert "mất kết nối" in item(pictures, picture_id)["error"]
    assert pictures.retry(picture_id)
    assert pictures.claim("a").id == picture_id


def test_a_name_that_starts_like_another_keeps_its_picture(pictures):
    ask(pictures, 2)
    long = pictures.claim("kira-24gb")
    pictures.claim("kira")
    assert pictures.claim("kira")
    assert pictures.heartbeat(long.id, long.lease, 1)


def test_painting_errors(pictures):
    picture_id, = ask(pictures)
    for _ in range(MAX_PAINT_ERRORS):
        claim = pictures.claim("a")
        pictures.fail(claim.id, claim.lease, "hết RAM")
    assert pictures.claim("a") is None
    assert item(pictures, picture_id)["error"] == "Vẽ bị lỗi: hết RAM"
    assert not pictures.retry("khong-co")


def test_a_late_failure_changes_nothing(pictures, clock):
    ask(pictures)
    old = pictures.claim("a")
    clock.now += LEASE_SECONDS + 1
    new = pictures.claim("b")
    pictures.fail(old.id, old.lease, "x")
    assert pictures.heartbeat(new.id, new.lease, 1)


def test_deleting_stops_the_painter(pictures):
    picture_id, = ask(pictures)
    claim = pictures.claim("a")
    assert pictures.request_delete(picture_id)
    assert not pictures.heartbeat(claim.id, claim.lease, 2)
    assert not pictures.wanted(claim.id)
    assert pictures.claim("a") is None


def test_a_late_picture_is_still_a_picture(pictures, clock):
    picture_id, = ask(pictures)
    pictures.claim("a")
    clock.now += LEASE_SECONDS + 1
    new = pictures.claim("b")
    assert pictures.wanted(picture_id)
    pictures.complete(picture_id)
    assert not pictures.wanted(picture_id)
    assert not pictures.heartbeat(new.id, new.lease, 4)
    pictures.complete(picture_id)
    assert item(pictures, picture_id)["state"] == "pushing"


def test_again_is_a_new_picture_of_the_same_words(pictures):
    picture_id, = ask(pictures, shape="tall")
    again = pictures.again(picture_id)
    first, second = pictures.claim("a"), pictures.claim("b")
    assert (second.id, second.prompt, second.width, second.height) == (again, first.prompt, first.width, first.height)
    assert second.seed != first.seed
    assert pictures.again("khong-co") is None


def test_a_restart_of_the_server_is_not_the_painters_fault(pictures, clock):
    ask(pictures)
    claim = pictures.claim("a")
    clock.now += LEASE_SECONDS * 3
    pictures.extend_leases()
    assert pictures.claim("b") is None
    assert pictures.heartbeat(claim.id, claim.lease, 3)


def test_pushing(pictures, clock):
    picture_id, = ask(pictures)
    paint(pictures, clock, "a", 100)
    ready, = pictures.to_push()
    assert ready["hub_path"].startswith(f"image/2026/12/{picture_id}-quan-ca-phe-pho-co")
    assert ready["hub_path"].endswith(".png") and ready["text"] == "Quán cà phê phố cổ"
    pictures.push_done([picture_id])
    assert pictures.to_push() == [] and item(pictures, picture_id)["state"] == "done"
    assert pictures.pushed_path(picture_id) == ready["hub_path"]


def test_a_picture_lost_in_a_power_cut_is_painted_again(pictures, clock):
    picture_id, = ask(pictures)
    paint(pictures, clock, "a", 100)
    pictures.paint_again(picture_id)
    assert pictures.claim("a").id == picture_id


def test_pages(pictures, clock):
    for n in range(6):
        ask(pictures, 4, prompt=f"Ảnh số {n}")
    items, total = pictures.items(1)
    assert total == 24 and len(items) == 24 - pictures.PAGE
    assert pictures.items(0)[0][0]["prompt"] == "Ảnh số 5"


@pytest.mark.parametrize(("raw", "message"), [
    ("  ...  ", "Chưa có mô tả nào để vẽ."), ("", "Chưa có mô tả nào để vẽ."),
    ("a" * 2001, "Mô tả dài 2.001 ký tự, tối đa 2.000."), ("a" * 20_000, "Mô tả dài 20.000 ký tự, tối đa 2.000.")])
def test_prompts_that_are_refused(raw, message):
    with pytest.raises(ValueError, match=message.replace(".", r"\.")):
        clean_prompt(raw)


def test_prompts_are_cleaned():
    assert clean_prompt("  Quán\u200b cà  phê\r\n\r\nmưa \x00 ") == "Quán cà phê\n\nmưa"
