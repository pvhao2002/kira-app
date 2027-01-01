"""The pages with a fake hub, a slow fake reader, a fast fake painter and real videos (needs ffmpeg), to look at by hand: python tests/demo.py, then http://127.0.0.1:8095,
password mat-khau-thu"""
import contextlib
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import unquote

import httpx
import uvicorn
from starlette.responses import Response
from starlette.routing import Route

sys.path.insert(0, str(Path(__file__).parent))
from fakes import FakeHub, painting, tone  # noqa: E402

from kira_tts import painter, worker  # noqa: E402
from kira_tts.app import create_app  # noqa: E402
from kira_tts.pictures import Pictures  # noqa: E402
from kira_tts.publisher import PicturePublisher, Publisher, VideoMaker, VideoPublisher, run  # noqa: E402
from kira_tts.store import Store  # noqa: E402
from kira_tts.videos import Videos  # noqa: E402

data, key = Path(tempfile.mkdtemp()), "k" * 40
store, hub, stop = Store(data / "tts.db"), FakeHub(), threading.Event()
hub.link = lambda path, download: f"/worker/demo.mp4?{path}" if path.endswith(".mp4") else "/voices/mai-anh.mp3"
publisher = Publisher(store, hub, data)
pictures = Pictures(data / "pictures.db")
picture_publisher = PicturePublisher(pictures, hub, data)
videos = Videos(data / "tts.db")
video_publisher = VideoPublisher(videos, hub, data)
app = create_app(store, pictures, videos, hub, publisher, picture_publisher, video_publisher,
                 {"kira-24gb": key, "Kira VPS": "v" * 40}, "mat-khau-thu")
app.router.routes.insert(0, Route("/worker/demo.mp4", lambda request: Response(hub.files[unquote(request.url.query)], media_type="video/mp4")))
sound = tone(data / "x", seconds=2).read_bytes()


def read(text, voice):
    time.sleep(3)
    if "hỏng" in text:
        raise RuntimeError("giọng đọc thử bị lỗi")
    return sound


client = httpx.Client(base_url="http://127.0.0.1:8095", headers={"Authorization": f"Bearer {key}"})
threading.Thread(target=run, args=([publisher, picture_publisher, video_publisher], stop), daemon=True).start()
threading.Thread(target=run, args=([VideoMaker(videos, video_publisher)], stop), daemon=True).start()
threading.Thread(target=worker.run, args=(client, read, stop), daemon=True).start()


def paint(claim, on_step, stopped):
    for step in range(1, 9):
        if stopped.wait(2):
            raise painter.Stopped
        on_step(step)
    if "hỏng" in claim["prompt"]:
        raise painter.PaintError("hết RAM")
    return painting(claim["width"], claim["height"])


def paint_for_ever():
    painter.BEAT_SECONDS = 1
    while True:
        with contextlib.suppress(httpx.HTTPError):
            painter.work_once(client, paint)
        time.sleep(2)


threading.Thread(target=paint_for_ever, daemon=True).start()
uvicorn.run(app, port=8095, access_log=False)
