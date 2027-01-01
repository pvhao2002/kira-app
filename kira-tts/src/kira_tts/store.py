"""The queue: jobs and their segments in SQLite. Every rule about who reads what, and until when, is here."""
import secrets
import sqlite3
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .text import Segment, slugify, split_text

LEASE_SECONDS = 120
MAX_READ_ERRORS = 3
MAX_EXPIRIES = 10
PUSH_WAITS = (60, 300, 1800)
DELETE_WAIT = 60
VIETNAM = timezone(timedelta(hours=7))

WORKERS = "create table if not exists workers (name text primary key, seen real not null);"
SCHEMA = """
create table if not exists jobs (
  id text primary key, title text not null, voice text not null, text text not null, hub_path text not null,
  created_at real not null, seconds real, error text,
  failed integer not null default 0, push_started integer not null default 0, pushed integer not null default 0,
  deleting integer not null default 0, attempts integer not null default 0, next_at real not null default 0,
  clip text,  -- a voice of the owner; not a reference, because the job outlives it
  video text);  -- the files to show, see videos.py; null for an audio
create table if not exists voices (id text primary key, name text not null, created_at real not null);
create table if not exists segments (
  id integer primary key autoincrement,  -- never reused: a late worker must not hit another job's segment
  job_id text not null references jobs on delete cascade, idx integer not null, text text not null, gap real not null,
  done integer not null default 0, lease text, until real,
  errors integer not null default 0, expiries integer not null default 0, unique (job_id, idx));
"""


@dataclass(frozen=True)
class Claim:
    segment_id: int
    lease: str
    voice: str
    text: str
    clip: str | None = None


class Table:
    """What jobs and pictures have in common: the database, the machines, and the way to Hugging Face."""
    TABLE = SCHEMA = ""
    ONLY = "1"  # which rows of the table are meant

    # ponytail: one connection behind one lock; fine for one owner and seven readers.
    def __init__(self, path: Path, clock: Callable[[], float] = time.time):
        self._clock = clock
        self._lock = threading.Lock()
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.execute("pragma journal_mode = wal")
        self._db.execute("pragma foreign_keys = on")
        self._db.executescript(self.SCHEMA + WORKERS)

    def _run(self, sql: str, *args) -> list[sqlite3.Row]:
        with self._lock, self._db:
            return self._db.execute(sql, args).fetchall()

    def pushed_path(self, item_id: str) -> str | None:
        rows = self._run(f"select hub_path from {self.TABLE} where id = ? and pushed = 1 and deleting = 0", item_id)
        return rows[0]["hub_path"] if rows else None

    def request_delete(self, item_id: str) -> bool:
        return bool(self._run(f"update {self.TABLE} set deleting = 1, next_at = 0, error = null where id = ? returning id", item_id))

    def seen(self, worker: str) -> None:
        self._run("insert into workers values (?, ?) on conflict (name) do update set seen = excluded.seen",
                  worker, self._clock())

    def last_seen(self) -> dict[str, float]:
        return {r["name"]: r["seen"] for r in self._run("select * from workers")}

    def push_started(self, ids: list[str]) -> None:
        for item_id in ids:
            self._run(f"update {self.TABLE} set push_started = 1 where id = ?", item_id)

    def push_done(self, ids: list[str]) -> None:
        for item_id in ids:
            self._run(f"update {self.TABLE} set pushed = 1, error = null where id = ?", item_id)

    def push_failed(self, ids: list[str], reason: str, permanent: bool) -> None:
        for item_id in ids:
            attempts = self._run(f"update {self.TABLE} set attempts = attempts + 1, error = ? where id = ? returning attempts",
                                 reason, item_id)[0]["attempts"]
            if permanent or attempts > len(PUSH_WAITS):
                self._run(f"update {self.TABLE} set failed = 1 where id = ?", item_id)
            else:
                self._run(f"update {self.TABLE} set next_at = ? where id = ? and deleting = 0",
                          self._clock() + PUSH_WAITS[attempts - 1], item_id)

    def to_delete(self) -> list[dict]:
        return [{"id": r["id"], "hub_path": r["hub_path"] if r["push_started"] else None} for r in self._run(
            f"select id, hub_path, push_started from {self.TABLE} where {self.ONLY} and deleting = 1 and next_at <= ?", self._clock())]

    def delete_failed(self, item_id: str, reason: str) -> None:
        self._run(f"update {self.TABLE} set next_at = ?, error = ? where id = ?", self._clock() + DELETE_WAIT, reason, item_id)

    def remove(self, item_id: str) -> None:
        self._run(f"delete from {self.TABLE} where id = ?", item_id)


class Store(Table):
    TABLE, SCHEMA, ONLY = "jobs", SCHEMA, "video is null"

    def __init__(self, path: Path, clock: Callable[[], float] = time.time):
        super().__init__(path, clock)
        there = {c["name"] for c in self._run("pragma table_info(jobs)")}
        for column in {"clip", "video"} - there:  # a database from before the owner's voices, or the videos
            self._run(f"alter table jobs add column {column} text")

    # The page

    def add_voice(self, voice_id: str, name: str) -> None:
        self._run("insert into voices values (?, ?, ?)", voice_id, name, self._clock())

    def voices(self) -> list[dict]:
        return [dict(r) for r in self._run("select id, name from voices order by created_at desc, rowid desc")]

    def remove_voice(self, voice_id: str, force: bool = False) -> bool:
        """False when a job still has to be read with it."""
        return bool(self._run("""delete from voices where id = ? and (? or not exists (
            select 1 from jobs j join segments s on s.job_id = j.id
            where j.clip = voices.id and j.failed = 0 and j.deleting = 0 and s.done = 0)) returning id""", voice_id, force))

    def create_job(self, title: str, voice: str, text: str, clip: str | None = None) -> str:
        job_id = secrets.token_hex(4)
        month = datetime.fromtimestamp(self._clock(), VIETNAM).strftime("%Y/%m")
        # The path is fixed here, so pushing twice overwrites instead of leaving two copies.
        self._add(job_id, title, voice, text, f"audio/{month}/{job_id}-{slugify(title)}.mp3", clip, split_text(text))
        return job_id

    def _add(self, job_id: str, title: str, voice: str, text: str, hub_path: str, clip: str | None, segments: list[Segment],
             video: str | None = None) -> None:
        with self._lock, self._db:
            self._db.execute("""insert into jobs (id, title, voice, text, hub_path, created_at, clip, video)
                                values (?,?,?,?,?,?,?,?)""", (job_id, title, voice, text, hub_path, self._clock(), clip, video))
            self._db.executemany("insert into segments (job_id, idx, text, gap) values (?,?,?,?)",
                                 [(job_id, i, s.text, s.gap_after) for i, s in enumerate(segments)])

    def _page(self, page: int, size: int) -> tuple[list[sqlite3.Row], int]:
        return self._run(f"""
            select j.*, count(*) as total, sum(s.done) as finished, count(s.lease) as leased
            from jobs j join segments s on s.job_id = j.id where {self.ONLY}
            group by j.id order by j.created_at desc, j.rowid desc limit ? offset ?""", size, page * size
                         ), self._run(f"select count(*) from jobs where {self.ONLY}")[0][0]

    def list_jobs(self, page: int, size: int = 20) -> tuple[list[dict], int]:
        rows, total = self._page(page, size)
        jobs = [{"id": r["id"], "title": r["title"], "voice": r["voice"], "state": _state(r), "done": r["finished"],
                 "total": r["total"], "error": r["error"], "seconds": r["seconds"], "created_at": r["created_at"]}
                for r in rows]
        return jobs, total

    def retry(self, job_id: str) -> bool:
        with self._lock, self._db:
            changed = self._db.execute("""update jobs set failed = 0, error = null, attempts = 0, next_at = 0
                                          where id = ? and failed = 1 and deleting = 0""", (job_id,)).rowcount
            if changed:
                self._db.execute("update segments set errors = 0, expiries = 0 where job_id = ? and done = 0", (job_id,))
        return bool(changed)

    # The workers

    def claim(self, worker: str, clips: bool = False) -> Claim | None:
        """Only with clips=True also jobs in a voice of the owner: workers from before that cannot read them."""
        self.expire_leases()  # here too, because the background round can be busy with a slow push
        rows = self._run("""
            update segments set lease = ?, until = ? where id = (
              select s.id from segments s join jobs j on j.id = s.job_id
              where s.done = 0 and s.lease is null and j.failed = 0 and j.deleting = 0 and (? or j.clip is null)
              order by j.created_at, j.rowid, s.idx limit 1)
            returning id, lease, text, (select voice from jobs where id = job_id) as voice,
                      (select clip from jobs where id = job_id) as clip""",
                         f"{worker}:{secrets.token_hex(8)}", self._clock() + LEASE_SECONDS, clips)
        return Claim(*(rows[0][k] for k in ("id", "lease", "voice", "text", "clip"))) if rows else None

    def heartbeat(self, segment_id: int, lease: str) -> bool:
        return bool(self._run("""update segments set until = ? where id = ? and lease = ? and done = 0
                                 and job_id in (select id from jobs where deleting = 0) returning id""",
                              self._clock() + LEASE_SECONDS, segment_id, lease))

    def segment_path(self, segment_id: int) -> tuple[str, int] | None:
        """Where the audio belongs, or None when it is no longer wanted. The lease does not matter: a late result is good too."""
        rows = self._run("""select s.job_id, s.idx from segments s join jobs j on j.id = s.job_id
                            where s.id = ? and s.done = 0 and j.deleting = 0""", segment_id)
        return (rows[0]["job_id"], rows[0]["idx"]) if rows else None

    def complete(self, segment_id: int) -> None:
        self._run("update segments set done = 1, lease = null where id = ?", segment_id)

    def fail(self, segment_id: int, lease: str, reason: str) -> None:
        with self._lock, self._db:
            row = self._db.execute("""update segments set errors = errors + 1, lease = null
                                      where id = ? and lease = ? and done = 0 returning job_id, idx, errors""",
                                   (segment_id, lease)).fetchall()
            if row and row[0]["errors"] >= MAX_READ_ERRORS:
                self._db.execute("update jobs set failed = 1, error = ? where id = ?",
                                 (f"Đọc đoạn {row[0]['idx'] + 1} bị lỗi: {reason[:200]}", row[0]["job_id"]))

    def expire_leases(self) -> None:
        with self._lock, self._db:
            self._db.execute("""update segments set lease = null, expiries = expiries + 1
                                where lease is not null and until < ?""", (self._clock(),))
            self._db.execute("""update jobs set failed = 1, error = 'Máy đọc liên tục mất kết nối.' where failed = 0
                                and id in (select job_id from segments where done = 0 and expiries >= ?)""",
                             (MAX_EXPIRIES,))

    def extend_leases(self) -> None:
        """At start-up: the workers could not reach this server while it was down, which is not their fault."""
        self._run("update segments set until = ? where lease is not null", self._clock() + LEASE_SECONDS)

    # The publisher

    def to_push(self) -> list[dict]:
        rows = self._run(f"""
            select id, title, text, hub_path, seconds from jobs
            where {self.ONLY} and failed = 0 and pushed = 0 and deleting = 0 and next_at <= ?
              and not exists (select 1 from segments where job_id = jobs.id and done = 0)
            order by created_at""", self._clock())
        return [dict(r) | {"gaps": [s["gap"] for s in self._run(
            "select gap from segments where job_id = ? order by idx", r["id"])]} for r in rows]

    def read_again(self, job_id: str, indexes: list[int]) -> None:
        for index in indexes:
            self._run("update segments set done = 0 where job_id = ? and idx = ?", job_id, index)

    def set_seconds(self, job_id: str, seconds: float) -> None:
        self._run("update jobs set seconds = ? where id = ?", seconds, job_id)


def _state(row: sqlite3.Row) -> str:
    if row["deleting"]:
        return "deleting"
    if row["failed"]:
        return "error"
    if row["pushed"]:
        return "done"
    if row["finished"] == row["total"]:
        return "pushing"
    return "reading" if row["finished"] or row["leased"] else "waiting"
