"""One machine that reads: asks the server for segments, turns them into audio, sends it back. Keeps nothing."""
import contextlib
import io
import json
import logging
import os
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path

import httpx
import numpy as np
import soundfile as sf

from .audio import MP3, RATE

log = logging.getLogger(__name__)
POLL_SECONDS = 3
BEAT_SECONDS = 30
LONGEST_WAIT = 30
LONGEST_READING = 15 * 60  # a segment takes about a minute
SEND_TRIES = 10
SAMPLE = "Xin chào, đây là giọng {name}. Mình sẽ đọc bài của bạn bằng giọng này, nghe có vừa ý không?"
Read = Callable[[str, str], bytes]


def work_once(client: httpx.Client, read: Read, pause: Callable[[float], None] = time.sleep) -> bool:
    """Read one segment. False when there was none."""
    answer = client.post("/worker/claim")
    if answer.status_code == 204:
        return False
    answer.raise_for_status()
    claim = answer.json()
    path, lease = f"/worker/segments/{claim['segment_id']}", {"lease": claim["lease"]}
    finished, dropped = threading.Event(), threading.Event()

    def beat():
        started = time.monotonic()
        while not finished.wait(BEAT_SECONDS):
            if time.monotonic() - started > LONGEST_READING:
                log.error("segment %s: stuck, starting again", claim["segment_id"])
                os._exit(1)  # a stuck thread cannot be stopped; Docker starts the worker again and the lease runs out
            with contextlib.suppress(httpx.HTTPError):
                if client.post(path + "/heartbeat", json=lease).status_code == 410:
                    dropped.set()
                    return

    threading.Thread(target=beat, daemon=True).start()
    try:
        started = time.monotonic()
        try:
            audio = read(claim["text"], claim["voice"])
        except Exception as e:  # whatever went wrong, the server decides whether someone tries again
            log.error("segment %s: %s", claim["segment_id"], type(e).__name__)
            client.post(path + "/fail", json=lease | {"reason": f"{type(e).__name__}: {e}"[:200]})
            return True
        log.info("segment %s: %d characters in %.0f s", claim["segment_id"], len(claim["text"]), time.monotonic() - started)
        if not dropped.is_set():
            _send(client, path, lease, audio, pause)
        return True
    finally:
        finished.set()


def _send(client: httpx.Client, path: str, lease: dict, audio: bytes, pause: Callable[[float], None]) -> None:
    for n in range(SEND_TRIES):
        with contextlib.suppress(httpx.HTTPError):
            status = client.put(path + "/audio", content=audio).status_code
            if status == 204:
                return
            if status in (413, 422):
                client.post(path + "/fail", json=lease | {"reason": f"server refused the audio ({status})"})
                return
        pause(min(LONGEST_WAIT, POLL_SECONDS * 2**n))
    log.error("audio not delivered; the segment will be read again")


def run(client: httpx.Client, read: Read, stop: threading.Event) -> None:
    wait = POLL_SECONDS
    while not stop.is_set():
        try:
            wait = 0 if work_once(client, read) else POLL_SECONDS
        except Exception as e:  # a reader that ends here would leave the machine quietly slower
            wait = min(LONGEST_WAIT, max(POLL_SECONDS, wait) * 2)
            log.warning("server not reachable (%s), again in %d s", type(e).__name__, wait)
        stop.wait(wait)


def encode(wave: np.ndarray) -> bytes:
    if len(wave) <= RATE * 0.1:
        raise ValueError("đoạn này đọc không ra tiếng")
    file = io.BytesIO()
    sf.write(file, wave, RATE, format="FLAC")
    return file.getvalue()


def load_voice():
    from vieneu import Vieneu

    tts = Vieneu(backend="onnx", device="cpu", precision="fp32", threads=1)
    # The SDK lets one reading run at a time. Each reading keeps its own state and ONNX Runtime sessions may be shared,
    # so all readers use this one model: one core each was 2.5 times faster than three cores on one segment.
    # Checked for vieneu 3.9.2; look again before raising the pin. Forking instead hangs.
    if not hasattr(tts.engine, "_lock"):
        raise RuntimeError("vieneu changed: engine._lock is gone, check that readings may still run in parallel")
    tts.engine._lock = contextlib.nullcontext()
    return tts


def write_samples(folder: Path) -> None:
    tts = load_voice()
    folder.mkdir(parents=True, exist_ok=True)
    for voice in json.loads((Path(__file__).parent / "static" / "voices.json").read_text("utf-8")):
        with sf.SoundFile(folder / f"{voice['sample']}.mp3", "w", RATE, 1, **MP3) as file:
            file.write(tts.infer(SAMPLE.format(name=voice["name"]), voice=voice["name"]))
        print(voice["name"], flush=True)


def main() -> None:
    if sys.argv[1:2] == ["--samples"]:
        return write_samples(Path(sys.argv[2]))
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    client = httpx.Client(base_url=os.environ["SERVER_URL"], timeout=60, headers={
        "Authorization": f"Bearer {os.environ['WORKER_KEY']}",
        "User-Agent": "kira-tts-worker/1"})  # Cloudflare turns some default Python agents away
    tts, readers = load_voice(), int(os.environ.get("READERS", "1"))
    log.info("ready, %d readers", readers)
    stop = threading.Event()
    threads = [threading.Thread(target=run, args=(client, lambda text, voice: encode(tts.infer(text, voice=voice)), stop))
               for _ in range(readers)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()


if __name__ == "__main__":
    main()
