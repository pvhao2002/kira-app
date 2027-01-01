"""The background round: expired leases, deleting, joining, pushing. One thread for audio and pictures, because Hugging Face
refuses two pushes at once."""
import logging
import shutil
import threading
from pathlib import Path

from .audio import check_flac, join
from .hub import HubError
from .image import check_png
from .pictures import Pictures
from .store import Store, Table

log = logging.getLogger(__name__)
ROUND_SECONDS = 5


def run(publishers: list["Shelf"], stop: threading.Event) -> None:
    while not stop.wait(ROUND_SECONDS):
        for publisher in publishers:
            try:
                publisher.tick()
            except Exception as e:  # the next round tries again; the message could hold a title, so only its kind is logged
                log.error("round failed: %s", type(e).__name__)


class Shelf:
    """Pushes and deletes finished things. Each has its own folder until it is on Hugging Face."""
    KIND = FINAL = ""

    def __init__(self, store: Table, hub, data: Path):
        self._store, self._hub, self._jobs = store, hub, data / self.KIND
        self._jobs.mkdir(parents=True, exist_ok=True)

    def tick(self) -> None:
        self._store.expire_leases()
        for job in self._store.to_delete():
            self._delete(job)
        self._push([job for job in self._store.to_push() if self._ready(job)])

    def _ready(self, job: dict) -> bool:
        raise NotImplementedError

    def final(self, job_id: str) -> Path:
        return self._jobs / job_id / self.FINAL

    def _delete(self, job: dict) -> None:
        if job["hub_path"]:
            try:
                self._hub.delete([job["hub_path"], _text_path(job)])
            except HubError as e:
                log.warning("%s %s: delete failed", self.KIND, job["id"])
                self._store.delete_failed(job["id"], str(e))
                return
        shutil.rmtree(self._jobs / job["id"], ignore_errors=True)
        self._store.remove(job["id"])

    def _push(self, jobs: list[dict]) -> None:
        if not jobs:
            return
        ids = [job["id"] for job in jobs]
        files = {job["hub_path"]: self.final(job["id"]) for job in jobs} | {_text_path(job): job["text"].encode() for job in jobs}
        self._store.push_started(ids)
        try:
            self._hub.push(files, f"Add {len(ids)} {self.KIND}")
        except HubError as e:
            log.warning("push of %d failed, permanent=%s", len(ids), e.permanent)
            self._store.push_failed(ids, str(e), e.permanent)
            return
        self._store.push_done(ids)
        for job_id in ids:
            shutil.rmtree(self._jobs / job_id, ignore_errors=True)
        log.info("pushed %d %s", len(ids), self.KIND)


class Publisher(Shelf):
    KIND, FINAL = "jobs", "final.mp3"
    _store: Store

    def __init__(self, store: Store, hub, data: Path):
        super().__init__(store, hub, data)
        self._clips = data / "voices"  # recordings of the owner's voices: never pushed

    def clip_file(self, voice_id: str) -> Path:
        return self._clips / f"{voice_id}.wav"

    def segment_file(self, job_id: str, index: int) -> Path:
        return self._jobs / job_id / f"{index:04}.flac"

    def _ready(self, job: dict) -> bool:
        if job["seconds"] and self.final(job["id"]).exists():
            return True
        parts = [(self.segment_file(job["id"], i), gap) for i, gap in enumerate(job["gaps"])]
        try:
            self._store.set_seconds(job["id"], join(parts, self.final(job["id"])))
            return True
        except (OSError, RuntimeError) as e:  # soundfile's errors are RuntimeErrors
            log.error("job %s: join failed: %s", job["id"], type(e).__name__)
            broken = [i for i, (path, _) in enumerate(parts) if not _good(path)]
            if broken:  # lost in a power cut; nothing but reading them again helps
                self._store.read_again(job["id"], broken)
                return False
            self._store.push_failed([job["id"]], "Không ghép được các đoạn audio.", permanent=True)
            return False


class PicturePublisher(Shelf):
    KIND, FINAL = "pictures", "final.png"
    _store: Pictures

    def __init__(self, store: Pictures, hub, data: Path):
        super().__init__(store, hub, data)
        self._previews = data / "previews"  # they stay here, so the list needs no address of Hugging Face for each picture
        self._previews.mkdir(exist_ok=True)

    def preview_file(self, picture_id: str) -> Path:
        return self._previews / f"{picture_id}.jpg"

    def _ready(self, picture: dict) -> bool:
        try:
            check_png(self.final(picture["id"]), (picture["width"], picture["height"]))
            return True
        except ValueError:  # lost in a power cut; nothing but painting it again helps
            log.error("picture %s: file is broken", picture["id"])
            self._store.paint_again(picture["id"])
            return False

    def _delete(self, picture: dict) -> None:
        self.preview_file(picture["id"]).unlink(missing_ok=True)
        super()._delete(picture)


def _good(path: Path) -> bool:
    try:
        check_flac(path)
        return True
    except ValueError:
        return False


def _text_path(job: dict) -> str:
    return job["hub_path"].rpartition(".")[0] + ".txt"
