"""The server: the page and its API, the worker API, and start-up. This port is local only, behind nginx."""
import json
import logging
import os
import secrets
import shutil
import threading
import time
from collections.abc import Callable
from functools import partial
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import unquote

import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi import Path as InPath
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StringConstraints
from starlette.requests import HTTPConnection

from .audio import check_clip, check_flac, settle
from .hub import HubError, HuggingFaceHub
from .image import check_png, write_preview
from .login import COOKIE, DAYS, Login, TooMany, WrongPassword
from .pictures import MAX_COUNT, Pictures, clean_prompt
from .publisher import PicturePublisher, Publisher, VideoMaker, VideoPublisher, run
from .store import Store, Table
from .text import clean_text, default_title
from .video import Broken, inspect
from .videos import MAX_FILES, Videos, check_script

MAX_UPLOAD = 30 * 2**20
MAX_FILE = 200 * 2**20  # a photo or a clip for a video
MAX_PIECE = 2**20  # nginx lets no more through
LEAST_FREE_DISK = 3 * 2**30
MAX_TITLE = 200
MAX_VOICE_NAME = 60
ONLINE_SECONDS = 60
STATIC = Path(__file__).parent / "static"
PAGES = {"/", "/index.html", "/pictures.html", "/videos.html"}
FILE_ID = "^[0-9a-f]{16}$"  # the server made it up, so it is safe as a file name
OPEN = {"/login", "/login.css", "/login.js", "/style.css", "/api/login"}


class NewJob(BaseModel):
    text: str
    voice: str
    title: str | None = None
    clip: str | None = None  # a voice of the owner, in place of voice


class NewVideo(NewJob):
    files: list[Annotated[str, StringConstraints(pattern=FILE_ID)]] = Field(min_length=1, max_length=MAX_FILES)


class NewPictures(BaseModel):
    prompt: str
    shape: Literal["square", "wide", "tall"]
    count: int = Field(ge=1, le=MAX_COUNT)


class Password(BaseModel):
    password: str


class Lease(BaseModel):
    lease: str


class Failure(Lease):
    reason: str


class Progress(Lease):
    step: int = Field(ge=0, le=1000)


class Gate:
    """Everything is closed without the login, also what is added later. The workers bring their own keys."""

    def __init__(self, app, login: Login):
        self.app, self.login = app, login

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and not self._open(scope):
            answer = RedirectResponse("/login", 303) if scope["path"] in PAGES else \
                JSONResponse({"message": "Hết phiên đăng nhập."}, 401)
            return await answer(scope, receive, send)
        await self.app(scope, receive, send)

    def _open(self, scope) -> bool:
        path = scope["path"]
        # ".." because the files of the page would also be found under /worker/../
        return (path in OPEN or path.startswith("/worker/") and ".." not in path
                or self.login.valid(HTTPConnection(scope).cookies.get(COOKIE, "")))


def create_app(store: Store, pictures: Pictures, videos: Videos, hub, publisher: Publisher, picture_publisher: PicturePublisher,
               video_publisher: VideoPublisher, worker_keys: dict[str, str], password: str, clock: Callable[[], float] = time.time) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    login = Login(password, clock)
    app.add_middleware(Gate, login=login)
    uploads = publisher.uploads
    voices = {v["name"] for v in json.loads((STATIC / "voices.json").read_text("utf-8"))}

    @app.exception_handler(HTTPException)
    async def refused(_, e: HTTPException):
        return JSONResponse({"message": e.detail}, e.status_code)

    @app.exception_handler(RequestValidationError)
    async def invalid(_, e):
        return JSONResponse({"message": "Yêu cầu không hợp lệ."}, 422)

    def from_the_page(x_kira_tts: Annotated[str, Header()] = "") -> None:
        # The browser adds the saved password to requests from any site; this header is what another site cannot add.
        if x_kira_tts != "1":
            raise HTTPException(403, "Yêu cầu này không đến từ trang.")

    def machine(authorization: Annotated[str, Header()] = "") -> str:
        for name, key in worker_keys.items():
            if secrets.compare_digest(authorization.encode(), f"Bearer {key}".encode()):
                return name
        raise HTTPException(401, "Sai khoá.")

    def worker(name: Annotated[str, Depends(machine)]) -> str:
        store.seen(name)
        return name

    def online(table: Table) -> list[dict]:
        seen = table.last_seen()
        return [{"name": name, "online": clock() - seen.get(name, 0) < ONLINE_SECONDS, "last_seen": seen.get(name)}
                for name in worker_keys]

    def address(table: Table, item_id: str, download: bool, missing: str) -> dict:
        path = table.pushed_path(item_id)
        if not path:
            raise HTTPException(404, missing)
        try:
            return {"url": hub.link(path, download)}
        except HubError as e:
            raise HTTPException(503, str(e)) from e  # Cloudflare puts its own page over a 502

    async def receive(request: Request, target: Path, check: Callable[[Path], None]) -> None:
        target.parent.mkdir(parents=True, exist_ok=True)
        unfinished = target.with_name(f"{target.name}.{secrets.token_hex(4)}")
        try:
            size = 0
            with unfinished.open("wb") as file:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_UPLOAD:
                        raise HTTPException(413, "File quá lớn.")
                    file.write(chunk)
            await run_in_threadpool(check, unfinished)
            await run_in_threadpool(settle, unfinished, target)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e
        finally:
            unfinished.unlink(missing_ok=True)

    # The login

    @app.get("/login")
    def login_page(request: Request):
        if login.valid(request.cookies.get(COOKIE, "")):
            return RedirectResponse("/", 303)
        return FileResponse(STATIC / "login.html")

    @app.post("/api/login", status_code=204, dependencies=[Depends(from_the_page)])
    def enter(body: Password, response: Response):
        try:
            cookie = login.enter(body.password)
        except WrongPassword as e:
            raise HTTPException(403, "Sai mật khẩu. Thử lại.") from e
        except TooMany as e:
            raise HTTPException(429, "Sai quá nhiều lần. Chờ 15 phút rồi thử lại.") from e
        # Lax, not strict: strict would ask for the password again after a link in a chat app.
        response.set_cookie(COOKIE, cookie, max_age=DAYS * 86400, secure=True, httponly=True, samesite="lax")

    @app.post("/api/logout", status_code=204, dependencies=[Depends(from_the_page)])
    def leave(response: Response):
        response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="lax")

    # The page

    @app.post("/api/jobs", status_code=201, dependencies=[Depends(from_the_page)])
    def create(job: NewJob):
        title, voice, text = wanted(job)
        return {"id": store.create_job(title, voice, text, job.clip)}

    def wanted(job: NewJob) -> tuple[str, str, str]:
        voice = own_voice(job.clip) if job.clip else job.voice if job.voice in voices else None
        if not voice:
            raise HTTPException(422, "Không có giọng này.")
        try:
            text = clean_text(job.text)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e
        try:
            title = clean_text((job.title or "")[:MAX_TITLE]).replace("\n", " ")
        except ValueError:
            title = default_title(text)
        return title, voice, text

    @app.get("/api/jobs")
    def jobs(page: Annotated[int, Query(ge=0, le=10**6)] = 0):
        items, total = store.list_jobs(page)
        return {"items": items, "total": total, "workers": online(store)}

    @app.post("/api/jobs/{job_id}/retry", status_code=204, dependencies=[Depends(from_the_page)])
    def retry(job_id: str):
        if not store.retry(job_id):
            raise HTTPException(404, "Bài này không còn lỗi hoặc đã xoá.")

    @app.delete("/api/jobs/{job_id}", status_code=204, dependencies=[Depends(from_the_page)])
    def delete(job_id: str):
        if not store.request_delete(job_id):
            raise HTTPException(404, "Bài này đã xoá.")

    @app.get("/api/jobs/{job_id}/audio")
    def audio(job_id: str, download: bool = False):
        return address(store, job_id, download, "Bài này chưa có audio.")

    # The owner's voices

    def own_voice(voice_id: str) -> str | None:
        return next((v["name"] for v in store.voices() if v["id"] == voice_id), None)

    def clip(voice_id: str) -> FileResponse:
        if not own_voice(voice_id):
            raise HTTPException(404, "Giọng này đã xoá.")
        return FileResponse(publisher.clip_file(voice_id), media_type="audio/wav")

    @app.get("/api/voices")
    def own_voices():
        return store.voices()

    # The name is in a header: nginx writes addresses to its log.
    @app.post("/api/voices", status_code=201, dependencies=[Depends(from_the_page)])
    async def add_voice(request: Request, x_name: Annotated[str, Header()] = ""):
        try:
            name = clean_text(unquote(x_name)).replace("\n", " ")
        except ValueError as e:
            raise HTTPException(422, "Đặt tên cho giọng này.") from e
        if len(name) > MAX_VOICE_NAME:
            raise HTTPException(422, f"Tên giọng tối đa {MAX_VOICE_NAME} ký tự.")
        taken = voices | {v["name"] for v in await run_in_threadpool(store.voices)}
        if name.casefold() in {t.casefold() for t in taken}:
            raise HTTPException(422, "Đã có giọng tên này, đặt tên khác.")
        voice_id = secrets.token_hex(4)
        await receive(request, publisher.clip_file(voice_id), check_clip)
        await run_in_threadpool(store.add_voice, voice_id, name)
        return {"id": voice_id}

    @app.get("/api/voices/{voice_id}/clip")
    def listen_to_clip(voice_id: str):
        return clip(voice_id)

    @app.delete("/api/voices/{voice_id}", status_code=204, dependencies=[Depends(from_the_page)])
    def delete_voice(voice_id: str):
        if not own_voice(voice_id):
            raise HTTPException(404, "Giọng này đã xoá.")
        if not store.remove_voice(voice_id):
            raise HTTPException(409, "Còn bài đang dùng giọng này, chờ đọc xong hoặc xoá bài đó trước.")
        publisher.clip_file(voice_id).unlink(missing_ok=True)

    # The page of the pictures

    @app.post("/api/pictures", status_code=201, dependencies=[Depends(from_the_page)])
    def ask(new: NewPictures):
        try:
            return {"ids": pictures.create(clean_prompt(new.prompt), new.shape, new.count)}
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    @app.get("/api/pictures")
    def picture_list(page: Annotated[int, Query(ge=0, le=10**6)] = 0):
        items, total = pictures.items(page)
        return {"items": items, "total": total, "workers": online(pictures)}

    @app.post("/api/pictures/{picture_id}/again", status_code=201, dependencies=[Depends(from_the_page)])
    def again(picture_id: str):
        new = pictures.again(picture_id)
        if not new:
            raise HTTPException(404, "Ảnh này đã xoá.")
        return {"ids": [new]}

    @app.post("/api/pictures/{picture_id}/retry", status_code=204, dependencies=[Depends(from_the_page)])
    def retry_picture(picture_id: str):
        if not pictures.retry(picture_id):
            raise HTTPException(404, "Ảnh này không còn lỗi hoặc đã xoá.")

    @app.delete("/api/pictures/{picture_id}", status_code=204, dependencies=[Depends(from_the_page)])
    def delete_picture(picture_id: str):
        if not pictures.request_delete(picture_id):
            raise HTTPException(404, "Ảnh này đã xoá.")

    @app.get("/api/pictures/{picture_id}/image")
    def picture(picture_id: str, download: bool = False):
        return address(pictures, picture_id, download, "Ảnh này chưa có trên Hugging Face.")

    @app.get("/api/pictures/{picture_id}/preview")
    def preview(picture_id: str):
        # Only names that the server made up itself end up in a path.
        if not pictures.painted(picture_id):
            raise HTTPException(404, "Ảnh này chưa vẽ xong.")
        return FileResponse(picture_publisher.preview_file(picture_id))

    # The page of the videos. A file comes in pieces, because nginx and Cloudflare refuse large ones.

    @app.post("/api/uploads", status_code=201, dependencies=[Depends(from_the_page)])
    def begin_upload():
        for file in uploads.iterdir():
            if clock() - file.stat().st_mtime > 86400:  # chosen, but never made into a video
                file.unlink(missing_ok=True)
        if shutil.disk_usage(uploads).free < LEAST_FREE_DISK:
            raise HTTPException(507, "Máy chủ gần hết chỗ. Xoá bớt video cũ rồi thử lại.")
        file_id = secrets.token_hex(8)
        (uploads / file_id).touch()
        return {"id": file_id}

    @app.put("/api/uploads/{file_id}", status_code=204, dependencies=[Depends(from_the_page)])
    async def upload_piece(file_id: Annotated[str, InPath(pattern=FILE_ID)], at: Annotated[int, Query(ge=0)], request: Request):
        piece = bytearray()
        async for chunk in request.stream():
            piece += chunk
            if len(piece) > MAX_PIECE or at + len(piece) > MAX_FILE:
                raise HTTPException(413, "File quá lớn.")
        await run_in_threadpool(keep_piece, uploads / file_id, at, bytes(piece))

    def keep_piece(path: Path, at: int, piece: bytes) -> None:
        if not path.exists():
            raise HTTPException(404, "File này không còn trên máy chủ. Bấm Tạo video lại.")
        with path.open("r+b") as file:
            if file.seek(0, os.SEEK_END) < at:
                raise HTTPException(409, "Thiếu một phần của file. Bấm Tạo video lại.")
            file.seek(at)  # the same piece again, when its answer was lost
            file.write(piece)

    @app.post("/api/videos", status_code=201, dependencies=[Depends(from_the_page)])
    def make_video(new: NewVideo):
        title, voice, text = wanted(new)
        try:
            check_script(text)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e
        if len(set(new.files)) < len(new.files):
            raise HTTPException(422, "Một file được gửi hai lần.")
        for n, file_id in enumerate(new.files, 1):
            try:
                inspect(uploads / file_id)
            except Broken as e:
                raise HTTPException(422, f"File thứ {n}: {e}.") from e
        video_id = videos.new_id()
        video_publisher.final(video_id).parent.mkdir()
        for file_id in new.files:
            (uploads / file_id).rename(video_publisher.medium_file(video_id, file_id))
        videos.create(video_id, title, voice, text, new.clip, new.files)
        return {"id": video_id}

    @app.get("/api/videos")
    def video_list(page: Annotated[int, Query(ge=0, le=10**6)] = 0):
        items, total = videos.items(page)
        return {"items": items, "total": total, "workers": online(store)}

    @app.post("/api/videos/{video_id}/retry", status_code=204, dependencies=[Depends(from_the_page)])
    def retry_video(video_id: str):
        if not videos.retry(video_id):
            raise HTTPException(404, "Video này không còn lỗi hoặc đã xoá.")

    @app.delete("/api/videos/{video_id}", status_code=204, dependencies=[Depends(from_the_page)])
    def delete_video(video_id: str):
        if not videos.request_delete(video_id):
            raise HTTPException(404, "Video này đã xoá.")

    @app.get("/api/videos/{video_id}/file")
    def video_file(video_id: str, download: bool = False):
        return address(videos, video_id, download, "Video này chưa có trên Hugging Face.")

    @app.get("/api/videos/{video_id}/preview")
    def video_preview(video_id: str):
        if not videos.rendered(video_id):
            raise HTTPException(404, "Video này chưa ghép xong.")
        return FileResponse(video_publisher.preview_file(video_id))

    # The workers

    @app.post("/worker/claim")
    def claim(name: Annotated[str, Depends(worker)], clips: bool = False):
        return store.claim(name, clips) or Response(status_code=204)

    @app.get("/worker/voices/{voice_id}", dependencies=[Depends(worker)])
    def clip_for_worker(voice_id: str):
        return clip(voice_id)

    @app.post("/worker/segments/{segment_id}/heartbeat", status_code=204, dependencies=[Depends(worker)])
    def heartbeat(segment_id: int, body: Lease):
        if not store.heartbeat(segment_id, body.lease):
            raise HTTPException(410, "Không còn việc này.")

    @app.post("/worker/segments/{segment_id}/fail", status_code=204, dependencies=[Depends(worker)])
    def fail(segment_id: int, body: Failure):
        store.fail(segment_id, body.lease, body.reason)

    @app.put("/worker/segments/{segment_id}/audio", status_code=204, dependencies=[Depends(worker)])
    async def upload(segment_id: int, request: Request):
        place = await run_in_threadpool(store.segment_path, segment_id)
        if not place:
            return  # read twice, or deleted: not the worker's problem
        await receive(request, publisher.segment_file(*place), check_flac)
        await run_in_threadpool(store.complete, segment_id)

    # The painters

    @app.post("/worker/pictures/claim")
    def claim_picture(name: Annotated[str, Depends(machine)]):
        return pictures.claim(name) or Response(status_code=204)

    @app.post("/worker/pictures/{picture_id}/heartbeat", status_code=204, dependencies=[Depends(machine)])
    def picture_heartbeat(picture_id: str, body: Progress):
        if not pictures.heartbeat(picture_id, body.lease, body.step):
            raise HTTPException(410, "Không còn việc này.")

    @app.post("/worker/pictures/{picture_id}/fail", status_code=204, dependencies=[Depends(machine)])
    def fail_picture(picture_id: str, body: Failure):
        pictures.fail(picture_id, body.lease, body.reason)

    @app.put("/worker/pictures/{picture_id}/image", status_code=204, dependencies=[Depends(machine)])
    async def upload_picture(picture_id: str, request: Request):
        size = await run_in_threadpool(pictures.wanted, picture_id)
        if not size:
            return  # painted twice, or deleted: not the painter's problem
        target, small = picture_publisher.final(picture_id), picture_publisher.preview_file(picture_id)
        await receive(request, target, partial(check_png, size=size))
        await run_in_threadpool(write_preview, target, small)
        await run_in_threadpool(pictures.complete, picture_id)
        if not await run_in_threadpool(pictures.painted, picture_id):  # deleted while it was on its way
            target.unlink(missing_ok=True)
            small.unlink(missing_ok=True)

    app.mount("/", StaticFiles(directory=STATIC, html=True))
    return app


def read_keys(value: str) -> dict[str, str]:
    """``name=key,name=key``, one key per machine."""
    keys = dict((part.strip() for part in pair.split("=", 1)) for pair in value.split(",") if "=" in pair)
    if not keys or any(len(k) < 32 for k in keys.values()) or len(set(keys.values())) != len(keys):
        raise ValueError("WORKER_KEYS needs name=key pairs, each with its own key of at least 32 characters")
    return keys


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    for client in ("httpx", "httpx2"):  # they log addresses, and those hold titles
        logging.getLogger(client).setLevel(logging.WARNING)
    data = Path(os.environ["DATA_DIR"])
    data.mkdir(parents=True, exist_ok=True)
    store = Store(data / "tts.db")
    store.extend_leases()
    pictures = Pictures(data / "pictures.db")
    pictures.extend_leases()
    hub = HuggingFaceHub(os.environ["HF_REPO"], os.environ["HF_TOKEN"])
    videos = Videos(data / "tts.db")
    publisher, picture_publisher = Publisher(store, hub, data), PicturePublisher(pictures, hub, data)
    video_publisher = VideoPublisher(videos, hub, data)
    app = create_app(store, pictures, videos, hub, publisher, picture_publisher, video_publisher,
                     read_keys(os.environ["WORKER_KEYS"]), os.environ.get("PAGE_PASSWORD", ""))
    # Never stopped: a push cut off half way is repeated to the same path at the next start.
    for together in ([publisher, picture_publisher, video_publisher], [VideoMaker(videos, video_publisher)]):
        threading.Thread(target=run, args=(together, threading.Event()), daemon=True).start()
    # Workers ask every three seconds; without this the log is nothing else.
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=8095, access_log=False)


if __name__ == "__main__":
    main()
