"""The queue of videos: jobs with files to show. Their sentences are read like those of any other job."""
import json
import secrets
from datetime import datetime

from .store import VIETNAM, Store, _state
from .text import number, slugify, split_sentences

MAX_FILES = 12
MAX_SCRIPT = 2000


def check_script(text: str) -> None:
    if len(text) > MAX_SCRIPT:
        raise ValueError(f"Lời thoại dài {number(len(text))} ký tự, tối đa {number(MAX_SCRIPT)}.")


class Videos(Store):
    ONLY = "video is not null"
    PAGE = 12

    def __init__(self, *args):
        super().__init__(*args)
        self._scenes: dict[str, int] = {}  # put together so far; after a restart it begins again anyway

    # The page

    def create(self, video_id: str, title: str, voice: str, text: str, clip: str | None, files: list[str]) -> None:
        month = datetime.fromtimestamp(self._clock(), VIETNAM).strftime("%Y/%m")
        self._add(video_id, title, voice, text, f"video/{month}/{video_id}-{slugify(title)}.mp4", clip, split_sentences(text), json.dumps(files))

    @staticmethod
    def new_id() -> str:
        return secrets.token_hex(4)

    def items(self, page: int) -> tuple[list[dict], int]:
        rows, total = self._page(page, self.PAGE)
        return [self._item(r) for r in rows], total

    def _item(self, r) -> dict:
        state, scenes = _state(r), len(json.loads(r["video"]))
        rendering = state == "pushing" and not r["seconds"]
        return {"id": r["id"], "title": r["title"], "voice": r["voice"], "state": "rendering" if rendering else state,
                "done": self._scenes.get(r["id"], 0) if rendering else r["finished"], "total": scenes if rendering else r["total"],
                "rendered": bool(r["seconds"]), "seconds": r["seconds"], "error": r["error"], "created_at": r["created_at"]}

    def rendered(self, video_id: str) -> bool:
        return bool(self._run("select 1 from jobs where id = ? and video is not null and seconds > 0 and deleting = 0", video_id))

    # Putting it together

    def to_render(self) -> dict | None:
        """The oldest one of which everything is read."""
        rows = self._run("""
            select id, video from jobs where video is not null and seconds is null and failed = 0 and deleting = 0
              and not exists (select 1 from segments where job_id = jobs.id and done = 0) order by created_at, rowid limit 1""")
        if not rows:
            return None
        sentences = self._run("select text, gap from segments where job_id = ? order by idx", rows[0]["id"])
        return {"id": rows[0]["id"], "files": json.loads(rows[0]["video"]), "sentences": [(s["text"], s["gap"]) for s in sentences]}

    def wanted(self, video_id: str) -> bool:
        return bool(self._run("select 1 from jobs where id = ? and deleting = 0", video_id))

    def exists(self, video_id: str) -> bool:
        return bool(self._run("select 1 from jobs where id = ?", video_id))

    def scene_done(self, video_id: str, scenes: int) -> None:
        self._scenes[video_id] = scenes

    def render_again(self, video_id: str) -> None:
        self._run("update jobs set seconds = null where id = ?", video_id)
