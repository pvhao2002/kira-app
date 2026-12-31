"""The queue of pictures. Every rule about who paints what, and until when, is here."""
import secrets
import sqlite3
from dataclasses import dataclass
from datetime import datetime

from .store import VIETNAM, Table
from .text import clean_text, number, slugify

FINISH = 3  # after the steps the picture is put together, which takes about as long as three of them
STEPS = 8  # what Qwen-Image-2.1-Turbo was made for
SHAPES = {"square": (1024, 1024), "wide": (1344, 768), "tall": (768, 1344)}
MAX_PROMPT = 2000
MAX_COUNT = 4
LEASE_SECONDS = 600  # painting again costs an hour, so a machine may be silent for longer than when reading
IDLE_SECONDS = 60
MAX_PAINT_ERRORS = 3
MAX_EXPIRIES = 5

SCHEMA = """
create table if not exists pictures (
  id text primary key, prompt text not null, width integer not null, height integer not null, seed integer not null,
  hub_path text not null, created_at real not null, error text,
  painted integer not null default 0, lease text, until real, started real, step integer not null default 0, step_at real,
  errors integer not null default 0, expiries integer not null default 0,
  failed integer not null default 0, push_started integer not null default 0, pushed integer not null default 0,
  deleting integer not null default 0, attempts integer not null default 0, next_at real not null default 0);
create table if not exists speeds (name text primary key, seconds real not null);  -- of the last picture of each machine
"""


@dataclass(frozen=True)
class PaintClaim:
    id: str
    lease: str
    prompt: str
    width: int
    height: int
    seed: int


def clean_prompt(raw: str) -> str:
    if len(raw.strip()) > MAX_PROMPT:
        raise ValueError(f"Mô tả dài {number(len(raw.strip()))} ký tự, tối đa {number(MAX_PROMPT)}.")
    try:
        return clean_text(raw)
    except ValueError as e:
        raise ValueError("Chưa có mô tả nào để vẽ.") from e


class Pictures(Table):
    TABLE, SCHEMA = "pictures", SCHEMA
    PAGE = 12

    # The page

    def create(self, prompt: str, shape: str, count: int) -> list[str]:
        return [self._add(prompt, *SHAPES[shape]) for _ in range(count)]

    def again(self, picture_id: str) -> str | None:
        rows = self._run("select prompt, width, height from pictures where id = ? and deleting = 0", picture_id)
        return self._add(*rows[0]) if rows else None

    def _add(self, prompt: str, width: int, height: int) -> str:
        picture_id, now = secrets.token_hex(4), self._clock()
        month = datetime.fromtimestamp(now, VIETNAM).strftime("%Y/%m")
        self._run("insert into pictures (id, prompt, width, height, seed, hub_path, created_at) values (?,?,?,?,?,?,?)",
                  picture_id, prompt, width, height, secrets.randbelow(2**31),
                  f"image/{month}/{picture_id}-{slugify(prompt)}.png", now)
        return picture_id

    def items(self, page: int) -> tuple[list[dict], int]:
        rows = self._run("select * from pictures order by created_at desc, rowid desc limit ? offset ?", self.PAGE, page * self.PAGE)
        return [{"id": r["id"], "prompt": r["prompt"], "width": r["width"], "height": r["height"], "state": _state(r),
                 "painter": _name(r["lease"]), "step": r["step"], "steps": STEPS, "left": self._left(r), "error": r["error"],
                 "painted": bool(r["painted"]), "created_at": r["created_at"]} for r in rows
                ], self._run("select count(*) from pictures")[0][0]

    def _left(self, r: sqlite3.Row) -> int | None:
        if not (r["lease"] and r["step"]):
            return None
        each = (r["step_at"] - r["started"]) / r["step"]
        return max(0, round(each * (STEPS + FINISH - r["step"]) - (self._clock() - r["step_at"])))

    def retry(self, picture_id: str) -> bool:
        return bool(self._run("""update pictures set failed = 0, error = null, attempts = 0, next_at = 0, errors = 0, expiries = 0
                                 where id = ? and failed = 1 and deleting = 0 returning id""", picture_id))

    # The painters

    def claim(self, painter: str) -> PaintClaim | None:
        self.seen(painter)
        # A machine paints one picture at a time, so one that asks has dropped what it had.
        self._run("""update pictures set lease = null, expiries = expiries + 1
                     where painted = 0 and substr(lease, 1, length(?) + 1) = ? || ':'""", painter, painter)
        self.expire_leases()
        now = self._clock()
        # One statement, so two machines never get the same picture. The slow ones leave a picture alone while enough faster
        # ones are idle and about to ask.
        rows = self._run("""
            with waiting as (select id, created_at, rowid as n from pictures
                             where painted = 0 and lease is null and failed = 0 and deleting = 0)
            update pictures set lease = ?, until = ?, started = ?, step = 0, step_at = ? where id = (
              select id from waiting
              where (select count(*) from waiting) > (
                select count(*) from speeds join workers using (name)
                where seconds < (select seconds from speeds where name = ?) and seen > ?
                  and not exists (select 1 from pictures where painted = 0 and substr(lease, 1, length(name) + 1) = name || ':'))
              order by created_at, n limit 1)
            returning id, lease, prompt, width, height, seed""",
                         f"{painter}:{secrets.token_hex(8)}", now + LEASE_SECONDS, now, now, painter, now - IDLE_SECONDS)
        return PaintClaim(**rows[0]) if rows else None

    def heartbeat(self, picture_id: str, lease: str, step: int) -> bool:
        """False when the machine should stop. One that was silent for too long goes on if nobody else has started."""
        self.seen(_name(lease))
        now = self._clock()
        return bool(self._run("""
            update pictures set lease = ?, until = ?, step_at = iif(step = ?, step_at, ?), step = ?
            where id = ? and (lease = ? or lease is null) and painted = 0 and failed = 0 and deleting = 0 returning id""",
                              lease, now + LEASE_SECONDS, step, now, step, picture_id, lease))

    def wanted(self, picture_id: str) -> tuple[int, int] | None:
        """The size it should have, or None when it is no longer wanted. The lease does not matter: a late picture is good too."""
        rows = self._run("select width, height from pictures where id = ? and painted = 0 and deleting = 0", picture_id)
        return tuple(rows[0]) if rows else None

    def painted(self, picture_id: str) -> bool:
        return bool(self._run("select 1 from pictures where id = ? and painted = 1 and deleting = 0", picture_id))

    def complete(self, picture_id: str) -> None:
        rows = self._run("select lease, started from pictures where id = ? and painted = 0 and lease is not null", picture_id)
        for r in rows:
            self._run("insert into speeds values (?, ?) on conflict (name) do update set seconds = excluded.seconds",
                      _name(r["lease"]), self._clock() - r["started"])
        self._run("""update pictures set painted = 1, lease = null, failed = 0, error = null
                     where id = ? and painted = 0""", picture_id)

    def fail(self, picture_id: str, lease: str, reason: str) -> None:
        self._run("""update pictures set errors = errors + 1, lease = null, failed = errors + 1 >= ?,
                     error = iif(errors + 1 >= ?, ?, null) where id = ? and lease = ? and painted = 0""",
                  MAX_PAINT_ERRORS, MAX_PAINT_ERRORS, f"Vẽ bị lỗi: {reason[:200]}", picture_id, lease)

    def expire_leases(self) -> None:
        self._run("update pictures set lease = null, expiries = expiries + 1 where painted = 0 and until < ? and lease is not null",
                  self._clock())
        self._run("""update pictures set failed = 1, error = 'Máy vẽ liên tục mất kết nối.'
                     where painted = 0 and failed = 0 and lease is null and expiries >= ?""", MAX_EXPIRIES)

    def extend_leases(self) -> None:
        self._run("update pictures set until = ? where lease is not null", self._clock() + LEASE_SECONDS)

    # The publisher

    def to_push(self) -> list[dict]:
        return [dict(r) for r in self._run("""
            select id, prompt as text, width, height, hub_path from pictures
            where painted = 1 and failed = 0 and pushed = 0 and deleting = 0 and next_at <= ? order by created_at""", self._clock())]

    def paint_again(self, picture_id: str) -> None:
        self._run("update pictures set painted = 0, step = 0 where id = ?", picture_id)


def _name(lease: str | None) -> str | None:
    return lease.rpartition(":")[0] if lease else None


def _state(row: sqlite3.Row) -> str:
    if row["deleting"]:
        return "deleting"
    if row["failed"]:
        return "error"
    if row["pushed"]:
        return "done"
    if row["painted"]:
        return "pushing"
    return "painting" if row["lease"] else "waiting"
