"""One machine that paints: asks the server for a picture, runs stable-diffusion.cpp, sends the PNG back. Keeps nothing."""
import contextlib
import logging
import os
import re
import subprocess
import tempfile
import threading
import time
from collections.abc import Callable
from pathlib import Path

import httpx

log = logging.getLogger(__name__)
POLL_SECONDS = 5
BEAT_SECONDS = 30
LONGEST_WAIT = 60
LONGEST_PAINTING = 6 * 3600  # one ARM core needs about two hours
SEND_TRIES = 120  # with LONGEST_WAIT about two hours; the picture took as long
STEPS = 8
# The schedule Qwen-Image-2.1-Turbo was trained for (model_index.json), and the end.
SIGMAS = "1.0,0.978453,0.95418,0.926626,0.89508,0.845148,0.704534,0.414568,0.0"
Paint = Callable[[dict, Callable[[int], None], threading.Event], bytes]


class PaintError(Exception):
    """Says what went wrong without the prompt: it ends up in a log."""


class Stopped(Exception):
    """Nobody wants this picture any more."""


def paint(claim: dict, on_step: Callable[[int], None], stopped: threading.Event, engine: list[str], models: Path,
          threads: int) -> bytes:
    with tempfile.TemporaryDirectory() as folder:
        prompt, out = Path(folder, "prompt"), Path(folder, "out.png")
        prompt.write_text(claim["prompt"], "utf-8")
        process = subprocess.Popen(
            [*engine, "--diffusion-model", str(models / "picture.gguf"), "--llm", str(models / "words.gguf"),
             "--vae", str(models / "vae.safetensors"), "--prompt-file", str(prompt), "-o", str(out),
             "-W", str(claim["width"]), "-H", str(claim["height"]), "-s", str(claim["seed"]), "-t", str(threads),
             "--steps", str(STEPS), "--sigmas", SIGMAS, "--cfg-scale", "1", "--attn-type", "off,diffusion=flash",
             "--mmap", "--backend", "cpu", "--vae-tiling", "--disable-image-metadata"],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        reader = threading.Thread(target=_follow, args=(process.stdout, on_step), daemon=True)
        reader.start()
        started = time.monotonic()
        try:
            while process.poll() is None:
                if stopped.wait(0.2):
                    raise Stopped
                if time.monotonic() - started > LONGEST_PAINTING:
                    raise PaintError("vẽ quá lâu")
        finally:
            process.kill()
            process.wait()
            reader.join()
        if process.returncode == -9:
            raise PaintError("hết RAM")
        if process.returncode:
            raise PaintError(f"máy vẽ dừng với mã {process.returncode}")
        if not out.exists():
            raise PaintError("máy vẽ không trả ảnh")
        return out.read_bytes()


def _follow(output, on_step: Callable[[int], None]) -> None:
    """Reads what the engine says: "| 3/8 - 260.14s/it". Later bars count the tiles of the picture and have another total."""
    step, rest = 0, ""
    while chunk := output.read1(4096):
        *lines, rest = re.split(r"[\r\n]", rest + chunk.decode("utf-8", "replace"))
        for line in lines:
            if (bar := re.search(rf"\| (\d+)/{STEPS} - ", line)) and int(bar[1]) > step:
                on_step(step := int(bar[1]))
            elif line.startswith("[E]"):  # only the place in its source: the message could hold the prompt
                log.error("engine error at %s", line.rpartition("--- ")[2] if "--- " in line else "an unknown place")


def work_once(client: httpx.Client, paint: Paint, pause: Callable[[float], None] = time.sleep) -> bool:
    """Paint one picture. False when there was none."""
    answer = client.post("/worker/pictures/claim")
    if answer.status_code == 204:
        return False
    answer.raise_for_status()
    claim = answer.json()
    path, lease = f"/worker/pictures/{claim['id']}", {"lease": claim["lease"]}
    finished, stopped, step = threading.Event(), threading.Event(), [0]

    def beat():
        while not finished.wait(BEAT_SECONDS):
            with contextlib.suppress(httpx.HTTPError):
                if client.post(path + "/heartbeat", json=lease | {"step": step[0]}).status_code == 410:
                    stopped.set()
                    return

    threading.Thread(target=beat, daemon=True).start()
    started = time.monotonic()
    try:
        picture = paint(claim, lambda n: step.__setitem__(0, n), stopped)
        log.info("picture %s: painted in %.0f s", claim["id"], time.monotonic() - started)
        _send(client, path, lease, picture, stopped, pause)
    except Stopped:
        log.info("picture %s: no longer wanted", claim["id"])
    except Exception as e:  # whatever went wrong, the server decides whether someone tries again
        log.error("picture %s: %s", claim["id"], e if isinstance(e, PaintError) else type(e).__name__)
        client.post(path + "/fail", json=lease | {"reason": str(e) if isinstance(e, PaintError) else type(e).__name__})
    finally:
        finished.set()
    return True


def _send(client: httpx.Client, path: str, lease: dict, picture: bytes, stopped: threading.Event,
          pause: Callable[[float], None]) -> None:
    for n in range(SEND_TRIES):
        if stopped.is_set():
            raise Stopped
        with contextlib.suppress(httpx.HTTPError):
            status = client.put(path + "/image", content=picture).status_code
            if status == 204:
                return
            if status in (413, 422):
                raise PaintError(f"máy chủ không nhận ảnh ({status})")
        pause(min(LONGEST_WAIT, POLL_SECONDS * 2**min(n, 5)))
    log.error("picture not delivered; it will be painted again")


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    client = httpx.Client(base_url=os.environ["SERVER_URL"], timeout=60, headers={
        "Authorization": f"Bearer {os.environ['WORKER_KEY']}",
        "User-Agent": "kira-tts-worker/1"})  # Cloudflare turns some default Python agents away
    threads = int(os.environ["READERS"])
    log.info("ready, %d threads", threads)
    wait = POLL_SECONDS
    while True:
        try:
            wait = 0 if work_once(client, lambda *args: paint(*args, ["sd-cli"], Path("/models"), threads)) else POLL_SECONDS
        except Exception as e:  # a painter that ends here would lose nothing, but it must not ask without a pause
            wait = min(LONGEST_WAIT, max(POLL_SECONDS, wait) * 2)
            log.warning("server not reachable (%s), again in %d s", type(e).__name__, wait)
        time.sleep(wait)


if __name__ == "__main__":
    main()
