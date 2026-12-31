"""The server: the page and its API, the worker API, and start-up. This port is local only, behind nginx."""
import json
import logging
import os
import secrets
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Annotated

import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.requests import HTTPConnection

from .audio import check_flac, settle
from .hub import HubError, HuggingFaceHub
from .login import COOKIE, DAYS, Login, TooMany, WrongPassword
from .publisher import Publisher
from .store import Store
from .text import clean_text, default_title

MAX_UPLOAD = 30 * 2**20
MAX_TITLE = 200
ONLINE_SECONDS = 60
STATIC = Path(__file__).parent / "static"
OPEN = {"/login", "/login.css", "/login.js", "/style.css", "/api/login"}


class NewJob(BaseModel):
    text: str
    voice: str
    title: str | None = None


class Password(BaseModel):
    password: str


class Lease(BaseModel):
    lease: str


class Failure(Lease):
    reason: str


class Gate:
    """Everything is closed without the login, also what is added later. The workers bring their own keys."""

    def __init__(self, app, login: Login):
        self.app, self.login = app, login

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and not self._open(scope):
            answer = RedirectResponse("/login", 303) if scope["path"] in ("/", "/index.html") else \
                JSONResponse({"message": "Hết phiên đăng nhập."}, 401)
            return await answer(scope, receive, send)
        await self.app(scope, receive, send)

    def _open(self, scope) -> bool:
        path = scope["path"]
        # ".." because the files of the page would also be found under /worker/../
        return (path in OPEN or path.startswith("/worker/") and ".." not in path
                or self.login.valid(HTTPConnection(scope).cookies.get(COOKIE, "")))


def create_app(store: Store, hub, publisher: Publisher, worker_keys: dict[str, str], password: str,
               clock: Callable[[], float] = time.time) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    login = Login(password, clock)
    app.add_middleware(Gate, login=login)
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

    def worker(authorization: Annotated[str, Header()] = "") -> str:
        for name, key in worker_keys.items():
            if secrets.compare_digest(authorization.encode(), f"Bearer {key}".encode()):
                store.seen(name)
                return name
        raise HTTPException(401, "Sai khoá.")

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
        if job.voice not in voices:
            raise HTTPException(422, "Không có giọng này.")
        try:
            text = clean_text(job.text)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e
        try:
            title = clean_text((job.title or "")[:MAX_TITLE]).replace("\n", " ")
        except ValueError:
            title = default_title(text)
        return {"id": store.create_job(title, job.voice, text)}

    @app.get("/api/jobs")
    def jobs(page: Annotated[int, Query(ge=0, le=10**6)] = 0):
        items, total = store.list_jobs(page)
        seen = store.last_seen()
        return {"items": items, "total": total, "workers": [
            {"name": name, "online": clock() - seen.get(name, 0) < ONLINE_SECONDS, "last_seen": seen.get(name)}
            for name in worker_keys]}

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
        path = store.pushed_path(job_id)
        if not path:
            raise HTTPException(404, "Bài này chưa có audio.")
        try:
            return {"url": hub.link(path, download)}
        except HubError as e:
            raise HTTPException(503, str(e)) from e  # Cloudflare puts its own page over a 502

    # The workers

    @app.post("/worker/claim")
    def claim(name: Annotated[str, Depends(worker)]):
        return store.claim(name) or Response(status_code=204)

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
        target = publisher.segment_file(*place)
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
            await run_in_threadpool(check_flac, unfinished)
            await run_in_threadpool(settle, unfinished, target)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e
        finally:
            unfinished.unlink(missing_ok=True)
        await run_in_threadpool(store.complete, segment_id)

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
    hub = HuggingFaceHub(os.environ["HF_REPO"], os.environ["HF_TOKEN"])
    publisher = Publisher(store, hub, data)
    app = create_app(store, hub, publisher, read_keys(os.environ["WORKER_KEYS"]),
                     os.environ.get("PAGE_PASSWORD", ""))
    # Never stopped: a push cut off half way is repeated to the same path at the next start.
    threading.Thread(target=publisher.run, args=(threading.Event(),), daemon=True).start()
    # Workers ask every three seconds; without this the log is nothing else.
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=8095, access_log=False)


if __name__ == "__main__":
    main()
