"""The background round: expired leases, deleting, joining, pushing. One thread, so nothing here can overlap."""
import logging
import shutil
import threading
from pathlib import Path

from .audio import check_flac, join
from .hub import HubError
from .store import Store

log = logging.getLogger(__name__)
ROUND_SECONDS = 5


class Publisher:
    def __init__(self, store: Store, hub, data: Path):
        self._store, self._hub, self._jobs = store, hub, data / "jobs"
        self._jobs.mkdir(parents=True, exist_ok=True)

    def segment_file(self, job_id: str, index: int) -> Path:
        return self._jobs / job_id / f"{index:04}.flac"

    def run(self, stop: threading.Event) -> None:
        while not stop.wait(ROUND_SECONDS):
            try:
                self.tick()
            except Exception as e:  # the next round tries again; the message could hold a title, so only its kind is logged
                log.error("round failed: %s", type(e).__name__)

    def tick(self) -> None:
        self._store.expire_leases()
        for job in self._store.to_delete():
            self._delete(job)
        self._push([job for job in self._store.to_push() if self._joined(job)])

    def _delete(self, job: dict) -> None:
        if job["hub_path"]:
            try:
                self._hub.delete([job["hub_path"], _text_path(job)])
            except HubError as e:
                log.warning("job %s: delete failed", job["id"])
                self._store.delete_failed(job["id"], str(e))
                return
        shutil.rmtree(self._jobs / job["id"], ignore_errors=True)
        self._store.remove(job["id"])

    def _joined(self, job: dict) -> bool:
        if job["seconds"] and self._mp3(job).exists():
            return True
        parts = [(self.segment_file(job["id"], i), gap) for i, gap in enumerate(job["gaps"])]
        try:
            self._store.set_seconds(job["id"], join(parts, self._mp3(job)))
            return True
        except (OSError, RuntimeError) as e:  # soundfile's errors are RuntimeErrors
            log.error("job %s: join failed: %s", job["id"], type(e).__name__)
            broken = [i for i, (path, _) in enumerate(parts) if not _good(path)]
            if broken:  # lost in a power cut; nothing but reading them again helps
                self._store.read_again(job["id"], broken)
                return False
            self._store.push_failed([job["id"]], "Không ghép được các đoạn audio.", permanent=True)
            return False

    def _push(self, jobs: list[dict]) -> None:
        if not jobs:
            return
        ids = [job["id"] for job in jobs]
        files = {job["hub_path"]: self._mp3(job) for job in jobs} | {_text_path(job): job["text"].encode() for job in jobs}
        self._store.push_started(ids)
        try:
            self._hub.push(files, f"Add {len(ids)} audio")
        except HubError as e:
            log.warning("push of %d failed, permanent=%s", len(ids), e.permanent)
            self._store.push_failed(ids, str(e), e.permanent)
            return
        self._store.push_done(ids)
        for job_id in ids:
            shutil.rmtree(self._jobs / job_id, ignore_errors=True)
        log.info("pushed %d", len(ids))

    def _mp3(self, job: dict) -> Path:
        return self._jobs / job["id"] / "final.mp3"


def _good(path: Path) -> bool:
    try:
        check_flac(path)
        return True
    except ValueError:
        return False


def _text_path(job: dict) -> str:
    return job["hub_path"].removesuffix(".mp3") + ".txt"
