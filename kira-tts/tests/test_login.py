from concurrent.futures import ThreadPoolExecutor

import pytest

from kira_tts.login import DAYS, MAX_WRONG, WINDOW, Login, TooMany, WrongPassword
from test_store import Clock

PASSWORD = "mật khẩu của chủ"


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def login(clock):
    return Login(PASSWORD, clock)


def wrong(login, times):
    for _ in range(times):
        with pytest.raises(WrongPassword):
            login.enter("sai rồi nhé")


def test_the_right_password_lasts_thirty_days(login, clock):
    cookie = login.enter(PASSWORD)
    clock.now += DAYS * 86400 - 1
    assert login.valid(cookie)
    clock.now += 2
    assert not login.valid(cookie)


def test_a_changed_cookie_is_refused(login):
    until, seal = login.enter(PASSWORD).split(".")
    for bad in ("", ".", until, f"{int(until) + 1}.{seal}", f"{until}.{seal[:-1]}", f"{until}.é", f"²{until}.{seal}", "x.y.z"):
        assert not login.valid(bad)


def test_a_new_password_ends_every_session(login, clock):
    assert not Login("một mật khẩu khác", clock).valid(login.enter(PASSWORD))


def test_a_restart_keeps_sessions(login, clock):
    assert Login(PASSWORD, clock).valid(login.enter(PASSWORD))


def test_the_same_word_typed_on_another_keyboard(login):
    import unicodedata
    assert login.valid(login.enter(unicodedata.normalize("NFD", PASSWORD)))


def test_too_many_wrong_passwords(login, clock):
    cookie = login.enter(PASSWORD)
    wrong(login, MAX_WRONG)
    with pytest.raises(TooMany):
        login.enter(PASSWORD)
    assert login.valid(cookie)
    clock.now += WINDOW + 1
    assert login.valid(login.enter(PASSWORD))


def test_the_right_password_does_not_clear_the_count(login):
    # Otherwise whoever guesses gets ten more tries each time the owner signs in.
    wrong(login, MAX_WRONG - 1)
    login.enter(PASSWORD)
    wrong(login, 1)
    with pytest.raises(TooMany):
        login.enter(PASSWORD)


def test_guessing_in_parallel_gets_no_extra_tries(login):
    def guess(n):
        try:
            login.enter(f"đoán lần {n}")
        except (WrongPassword, TooMany) as e:
            return type(e)
    with ThreadPoolExecutor(16) as pool:
        assert list(pool.map(guess, range(60))).count(WrongPassword) == MAX_WRONG


def test_a_short_password_is_refused_without_showing_it(clock):
    for bad in ("", "ngắn"):
        with pytest.raises(ValueError) as e:
            Login(bad, clock)
        assert not bad or bad not in str(e.value)
