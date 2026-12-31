"""The login of the page: one owner, one password, a signed cookie. Nothing is stored; a new password ends every session."""
import hashlib
import hmac
import threading
import time
import unicodedata
from collections.abc import Callable

COOKIE = "__Host-kira-tts"  # the prefix makes browsers insist on https and on this host only
DAYS = 30
MAX_WRONG = 10
WINDOW = 15 * 60
SHORTEST = 10


class WrongPassword(Exception):
    pass


class TooMany(Exception):
    pass


def _bytes(password: str) -> bytes:
    return unicodedata.normalize("NFC", password).encode("utf-8", "replace")  # Vietnamese keyboards differ


class Login:
    # ponytail: wrong passwords are counted for everyone together and forgotten at a restart; fine for one owner. Counting per
    # address needs an address that callers cannot make up.
    def __init__(self, password: str, clock: Callable[[], float] = time.time):
        if len(password) < SHORTEST:
            raise ValueError(f"PAGE_PASSWORD needs at least {SHORTEST} characters")
        self._password = _bytes(password)
        # Slow on purpose: a stolen cookie must not be a quick way to try passwords.
        self._key = hashlib.scrypt(self._password, salt=b"kira-tts session", n=2**14, r=8, p=1)
        self._clock = clock
        self._lock = threading.Lock()
        self._wrong: list[float] = []

    def enter(self, password: str) -> str:
        """The cookie for the right password."""
        with self._lock:
            now = self._clock()
            self._wrong = [t for t in self._wrong if t > now - WINDOW]
            if len(self._wrong) >= MAX_WRONG:
                raise TooMany
            if not hmac.compare_digest(_bytes(password), self._password):
                self._wrong.append(now)
                raise WrongPassword
        until = str(int(now) + DAYS * 86400)
        return f"{until}.{self._seal(until)}"

    def valid(self, cookie: str) -> bool:
        until, _, seal = cookie.partition(".")
        return hmac.compare_digest(seal.encode(), self._seal(until).encode()) and self._clock() < int(until)

    def _seal(self, until: str) -> str:
        return hmac.new(self._key, until.encode(), hashlib.sha256).hexdigest()
