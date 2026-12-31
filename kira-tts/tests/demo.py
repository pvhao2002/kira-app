"""The page with a fake hub and a slow fake reader, to look at by hand: python tests/demo.py, then http://127.0.0.1:8095,
password mat-khau-thu"""
import sys
import tempfile
import threading
import time
from pathlib import Path

import httpx
import uvicorn

sys.path.insert(0, str(Path(__file__).parent))
from fakes import FakeHub, tone  # noqa: E402

from kira_tts import worker  # noqa: E402
from kira_tts.app import create_app  # noqa: E402
from kira_tts.publisher import Publisher  # noqa: E402
from kira_tts.store import Store  # noqa: E402

data, key = Path(tempfile.mkdtemp()), "k" * 40
store, hub, stop = Store(data / "tts.db"), FakeHub(), threading.Event()
hub.link = lambda path, download: "/voices/mai-anh.mp3"
publisher = Publisher(store, hub, data)
app = create_app(store, hub, publisher, {"kira-24gb": key, "Kira VPS": "v" * 40}, "mat-khau-thu")
sound = tone(data / "x", seconds=2).read_bytes()


def read(text, voice):
    time.sleep(3)
    if "hỏng" in text:
        raise RuntimeError("giọng đọc thử bị lỗi")
    return sound


client = httpx.Client(base_url="http://127.0.0.1:8095", headers={"Authorization": f"Bearer {key}"})
threading.Thread(target=publisher.run, args=(stop,), daemon=True).start()
threading.Thread(target=worker.run, args=(client, read, stop), daemon=True).start()
uvicorn.run(app, port=8095, access_log=False)
