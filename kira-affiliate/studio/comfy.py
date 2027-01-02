"""Runs ComfyUI without its web page, one for each GPU, and holds the workflows and the model files they need."""
import json
import os
import queue
import shutil
import socket
import subprocess
import sys
import tarfile
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

VERSION = "v0.50.0"
SOURCE = f"https://codeload.github.com/Comfy-Org/ComfyUI/tar.gz/refs/tags/{VERSION}"
TORCH = ("torch", "torchvision", "--index-url", "https://download.pytorch.org/whl/cu130")
STEP_LIMIT = 60 * 60  # seconds for one picture or clip


class Stopped(Exception):
    """Says what went wrong in words for the owner."""


# folder in ComfyUI/models: (repository, path in it, GB). Everything here may be used to sell things: Apache 2.0.
# Wan2.2-TI2V-5B-Turbo is as fast and better known, but non-commercial.
WRITER = {"text_encoders/qwen3.5_9b_w4a8_gptq.safetensors": ("Comfy-Org/Qwen3.5", "text_encoders/qwen3.5_9b_w4a8_gptq.safetensors", 7.4)}
PAINTER = {
    "diffusion_models/flux-2-klein-4b.safetensors": ("Comfy-Org/Flux-2-Klein-4B", "split_files/diffusion_models/flux-2-klein-4b.safetensors", 7.8),
    "text_encoders/qwen_3_4b_fp4_flux2.safetensors": ("Comfy-Org/Flux-2-Klein-4B", "split_files/text_encoders/qwen_3_4b_fp4_flux2.safetensors", 3.9),
    "vae/flux2-vae.safetensors": ("Comfy-Org/Flux-2-Klein-4B", "split_files/vae/flux2-vae.safetensors", 0.4),
}
_WAN = {"text_encoders/umt5_xxl_int8_convrot.safetensors": ("Comfy-Org/Wan-2.2", "split_files/text_encoders/umt5_xxl_int8_convrot.safetensors", 5.7)}
FAST = _WAN | {
    "diffusion_models/fastwan2.2_ti2v_5b_int8_convrot.safetensors": ("NidAll/FastWan2.2-TI2V-5B-INT8-ConvRot", "fastwan2.2_ti2v_5b_int8_convrot.safetensors", 5.1),
    "vae/wan2.2_vae.safetensors": ("Comfy-Org/Wan-2.2", "split_files/vae/wan2.2_vae.safetensors", 1.5),
}
FINE = _WAN | {
    f"{folder}/{name}.safetensors": ("Comfy-Org/Wan-2.2", f"split_files/{folder}/{name}.safetensors", size)
    for folder, name, size in (
        ("diffusion_models", "wan2.2_i2v_high_noise_14B_fp8_scaled", 14.3), ("diffusion_models", "wan2.2_i2v_low_noise_14B_fp8_scaled", 14.3),
        ("loras", "wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise", 1.3), ("loras", "wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise", 1.3),
        ("vae", "wan_2.1_vae", 0.3))
}
SHARPENER = {
    "diffusion_models/relayvsr_x2_lightx2v_int8_convrot.safetensors": ("Comfy-Org/RelayVSR", "diffusion_models/relayvsr_x2_lightx2v_int8_convrot.safetensors", 5.2),
    "vae/relayvsr_flash_vae_x2_fp32.safetensors": ("Comfy-Org/RelayVSR", "vae/relayvsr_flash_vae_x2_fp32.safetensors", 0.2),
    "frame_interpolation/rife_v4.25_heavy.safetensors": ("Comfy-Org/Frame-Interpolation", "frame_interpolation/rife_v4.25_heavy.safetensors", 0.1),
}


# ---------------------------------------------------------------- the machines

def graphics_cards() -> int:
    try:
        found = subprocess.run(["nvidia-smi", "-L"], capture_output=True, text=True, timeout=60)
    except FileNotFoundError:
        return 0
    return found.stdout.count("GPU ") if found.returncode == 0 else 0


def old_torch(torch_cuda: str | None, driver_cuda: str | None) -> bool:
    """True when PyTorch is too old for ComfyUI's fast int8 and the driver can run a newer one."""
    number = lambda text: tuple(int(n) for n in (text or "0").split(".")[:2])
    return bool(torch_cuda) and number(torch_cuda) < (13, 0) <= number(driver_cuda)


def install(home: Path, say: Callable[[str], None] = print) -> None:
    """ComfyUI and what it needs, in an environment of its own, so the notebook's packages stay as they are."""
    if (home / "ready").exists():
        return
    say("Đang cài ComfyUI, khoảng 2 tới 5 phút…")
    shutil.rmtree(home / "env", ignore_errors=True)
    (home / "ComfyUI").mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(SOURCE, home / "comfy.tgz")
    with tarfile.open(home / "comfy.tgz") as file:
        members = [m for m in file.getmembers() if "/" in m.name]
        for m in members:
            m.name = m.name.split("/", 1)[1]
        file.extractall(home / "ComfyUI", members, filter="data")
    _run(sys.executable, "-m", "pip", "install", "-q", "virtualenv")
    _run(sys.executable, "-m", "virtualenv", "-q", "--system-site-packages", str(home / "env"))
    python = str(home / "env/bin/python")
    torch_cuda = subprocess.run([python, "-c", "import torch; print(torch.version.cuda or '')"], capture_output=True, text=True).stdout.strip()
    if old_torch(torch_cuda, _driver_cuda()):
        say("Đang cài PyTorch bản mới để chạy nhanh hơn…")
        _run(python, "-m", "pip", "install", "-q", "--upgrade", *TORCH)
    _run(python, "-m", "pip", "install", "-q", "-r", str(home / "ComfyUI/requirements.txt"))
    (home / "ready").touch()


def _driver_cuda() -> str | None:
    try:
        text = subprocess.run(["nvidia-smi"], capture_output=True, text=True, timeout=60).stdout
    except FileNotFoundError:
        return None
    return text.split("CUDA Version:")[1].split()[0] if "CUDA Version:" in text else None


def _run(*command: str) -> None:
    done = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True, text=True)
    if done.returncode:
        raise Stopped(f"Cài không được. Chạy lại ô này; nếu vẫn vậy thì gửi dòng sau:\n{done.stderr.strip()[-600:]}")


class Engine:
    """ComfyUI on every graphics card. Starts with the first thing to do; what is asked for together is shared out."""

    def __init__(self, home: Path, cards: int | None = None, options: tuple[str, ...] = (), python: str | None = None):
        self.home, self.options, self.python = home, options, python or str(home / "env/bin/python")
        self.cards = graphics_cards() if cards is None else cards
        self.models, self.out, self.put = home / "ComfyUI/models", home / "out", home / "in"
        self.running: dict[int, subprocess.Popen] = {}  # by port
        self.logs: dict[int, Path] = {}
        self.ready_for: set[str] = set()
        self._free: queue.Queue[int] = queue.Queue()

    def need(self, *sets: dict, say: Callable[[str], None] = print) -> None:
        """Downloads model files that are not there. Files of other steps make room when the disk is nearly full.
        Other models get a fresh ComfyUI: Colab has 12 GB of RAM, and nothing of the step before may stay in it."""
        wanted = {k: v for s in sets for k, v in s.items()}
        if self.ready_for != set(wanted):
            self.stop()
            self.ready_for = set(wanted)
        missing = {k: v for k, v in wanted.items() if not (self.models / k).exists()}
        if not missing:
            return
        size = sum(gb for _, _, gb in missing.values())
        every = [k for s in (WRITER, PAINTER, FAST, FINE, SHARPENER) for k in s]
        for old in every:
            if shutil.disk_usage(self.models).free / 1e9 > size + 5:
                break
            if old not in wanted and (self.models / old).exists():
                self.stop()
                (self.models / old).unlink()
        if (free := shutil.disk_usage(self.models).free / 1e9) < size + 1:
            raise Stopped(f"Ổ đĩa còn {free:.0f} GB, cần {size + 1:.0f} GB để tải model.")
        say(f"Đang tải model, {size:.0f} GB…")
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda item: _download(item[1][0], item[1][1], self.models / item[0]), missing.items()))

    def run(self, graphs: list[dict], done: Callable[[int, list], None], say: Callable[[str], None] = print) -> None:
        """Runs the workflows and calls ``done(number, files or texts)`` after each, in whatever order they end, in the thread of the caller:
        a notebook shows what comes from others in the wrong place."""
        self.start(say)
        with ThreadPoolExecutor(max(1, len(self.running))) as pool:
            jobs = {pool.submit(self._one, graph): n for n, graph in enumerate(graphs)}
            try:
                for job in as_completed(jobs):
                    done(jobs[job], job.result())
            except BaseException:  # the stop button too: what has not begun must not begin
                pool.shutdown(wait=False, cancel_futures=True)
                self.stop()
                raise

    def start(self, say: Callable[[str], None] = print) -> None:
        if self.running and all(p.poll() is None for p in self.running.values()):
            return
        self.stop()
        say("Đang khởi động ComfyUI…")
        for folder in (self.out, self.put):
            folder.mkdir(parents=True, exist_ok=True)
        for card in range(max(1, self.cards)):
            port = _free_port()
            self.logs[port] = self.home / f"comfy-{card}.log"
            with open(self.logs[port], "w") as log:
                self.running[port] = subprocess.Popen(
                    [self.python, "main.py", "--listen", "127.0.0.1", "--port", str(port), "--output-directory", str(self.out),
                     "--input-directory", str(self.put), "--temp-directory", str(self.home / f"temp-{card}"),
                     "--database-url", "sqlite:///:memory:", "--disable-all-custom-nodes", "--disable-api-nodes", *self.options],
                    cwd=self.home / "ComfyUI", stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                    env=os.environ | ({"CUDA_VISIBLE_DEVICES": str(card)} if self.cards else {}))
        until = time.monotonic() + 300
        for port, process in self.running.items():
            while True:
                try:
                    _ask(port, "/system_stats")
                    break
                except OSError:
                    if process.poll() is not None or time.monotonic() > until:
                        last = self._last_words(port)
                        self.stop()
                        raise Stopped(f"ComfyUI không khởi động được:\n{last}") from None
                    time.sleep(1)
            self._free.put(port)

    def stop(self) -> None:
        for process in self.running.values():
            process.terminate()
        for process in self.running.values():
            try:
                process.wait(20)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        self.running, self._free = {}, queue.Queue()

    def _last_words(self, port: int) -> str:
        return self.logs[port].read_text("utf-8", "replace")[-800:]

    def _one(self, graph: dict) -> list:
        port = self._free.get()
        try:
            return self._work(port, graph)
        finally:
            self._free.put(port)

    def _work(self, port: int, graph: dict) -> list:
        try:
            task = _ask(port, "/prompt", {"prompt": graph})["prompt_id"]
        except urllib.error.HTTPError as e:
            raise Stopped(f"ComfyUI không nhận việc: {e.read().decode('utf-8', 'replace')[:600]}") from None
        until = time.monotonic() + STEP_LIMIT
        while time.monotonic() < until:
            process = self.running.get(port)
            if process is None:
                raise Stopped("Đã dừng.")
            if process.poll() is not None:
                why = "hết bộ nhớ RAM" if process.returncode in (-9, 137) else self._last_words(port)
                raise Stopped(f"ComfyUI bị tắt giữa chừng: {why}")
            try:
                found = _ask(port, f"/history/{task}").get(task)
            except OSError:  # busy, or just gone: the next round knows
                found = None
            if found:
                return self._result(found)
            time.sleep(0.5)
        raise Stopped("Một cảnh làm quá một tiếng chưa xong, tao dừng lại.")

    def _result(self, found: dict) -> list:
        for kind, what in found["status"]["messages"]:
            if kind == "execution_error":
                text = f"{what.get('exception_type', '')} {what.get('exception_message', '')}".strip()
                raise Stopped("Card đồ hoạ hết bộ nhớ. Chọn chất lượng thấp hơn rồi chạy lại."
                              if "OutOfMemory" in text or "out of memory" in text else f"ComfyUI báo lỗi: {text[:500]}")
        results = []
        for output in found["outputs"].values():
            results += output.get("text", [])
            for item in [*output.get("images", []), *output.get("videos", [])]:
                if item.get("type") == "output":
                    results.append(self.out / item.get("subfolder", "") / item["filename"])
        if not results:
            raise Stopped("ComfyUI chạy xong mà không ra gì.")
        return results


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _ask(port: int, path: str, body: dict | None = None) -> dict:
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data, {"Content-Type": "application/json"})
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=60) as answer:
        return json.load(answer)


def _download(repository: str, path: str, to: Path) -> None:
    to.parent.mkdir(parents=True, exist_ok=True)
    unfinished = to.with_suffix(".part")
    for attempt in range(6):
        have = unfinished.stat().st_size if unfinished.exists() else 0
        try:
            request = urllib.request.Request(f"https://huggingface.co/{repository}/resolve/main/{path}", headers={"Range": f"bytes={have}-"} if have else {})
            with urllib.request.urlopen(request, timeout=60) as answer, unfinished.open("ab" if answer.status == 206 else "wb") as file:
                whole = (have if answer.status == 206 else 0) + int(answer.headers["Content-Length"])
                shutil.copyfileobj(answer, file, 1 << 22)
            if unfinished.stat().st_size == whole:
                return unfinished.rename(to) and None
        except OSError:
            time.sleep(2**attempt)
    raise Stopped(f"Tải {to.name} không xong. Kiểm tra mạng (Kaggle: bật Internet ở cột bên phải) rồi chạy lại ô này.")


# ---------------------------------------------------------------- the workflows

def node(kind: str, **inputs) -> dict:
    return {"class_type": kind, "inputs": inputs}


def write_graph(prompt: str, system: str, pictures: list[str], seed: int, length: int = 3000) -> dict:
    graph = {
        "clip": node("CLIPLoader", clip_name="qwen3.5_9b_w4a8_gptq.safetensors", type="stable_diffusion", device="default"),
        "system": node("PrimitiveStringMultiline", value=system),
        "text": node("TextGenerateV2", clip=["clip", 0], prompt=prompt, max_length=length, thinking=False, system_prompt=["system", 0], mtp="auto",
                     **{"sampling_mode": "on", "sampling_mode.temperature": 0.7, "sampling_mode.top_k": 20, "sampling_mode.top_p": 0.8,
                        "sampling_mode.min_p": 0.0, "sampling_mode.repetition_penalty": 1.0, "sampling_mode.presence_penalty": 0.0,
                        "sampling_mode.seed": seed}),
        "out": node("PreviewAny", source=["text", 0]),
    }
    for n, name in enumerate(pictures, 1):
        graph[f"load{n}"] = node("LoadImage", image=name)
        graph[f"small{n}"] = node("ImageScaleToTotalPixels", image=[f"load{n}", 0], upscale_method="area", megapixels=0.6, resolution_steps=32)
        graph["text"]["inputs"][f"images.image{n}"] = [f"small{n}", 0]
    return graph


def paint_graph(prompt: str, pictures: list[str], size: tuple[int, int], seed: int, name: str) -> dict:
    """FLUX.2 klein, distilled: 4 steps. ``pictures`` are what the prompt calls image 1, image 2, …"""
    graph = {
        "model": node("UNETLoader", unet_name="flux-2-klein-4b.safetensors", weight_dtype="default"),
        "clip": node("CLIPLoader", clip_name="qwen_3_4b_fp4_flux2.safetensors", type="flux2", device="default"),
        "vae": node("VAELoader", vae_name="flux2-vae.safetensors"),
        "yes0": node("CLIPTextEncode", clip=["clip", 0], text=prompt),
        "no0": node("ConditioningZeroOut", conditioning=["yes0", 0]),
        "empty": node("EmptyFlux2LatentImage", width=size[0], height=size[1], batch_size=1),
        "steps": node("Flux2Scheduler", steps=4, width=size[0], height=size[1]),
        "noise": node("RandomNoise", noise_seed=seed),
        "sampler": node("KSamplerSelect", sampler_name="euler"),
        "draw": node("SamplerCustomAdvanced", noise=["noise", 0], guider=["guide", 0], sampler=["sampler", 0], sigmas=["steps", 0], latent_image=["empty", 0]),
        "image": node("VAEDecode", samples=["draw", 0], vae=["vae", 0]),
        "out": node("SaveImage", images=["image", 0], filename_prefix=name),
    }
    for n, picture in enumerate(pictures, 1):
        graph[f"load{n}"] = node("LoadImage", image=picture)
        graph[f"scale{n}"] = node("ImageScaleToTotalPixels", image=[f"load{n}", 0], upscale_method="area", megapixels=1.0, resolution_steps=16)
        graph[f"code{n}"] = node("VAEEncode", pixels=[f"scale{n}", 0], vae=["vae", 0])
        for side in ("yes", "no"):
            graph[f"{side}{n}"] = node("ReferenceLatent", conditioning=[f"{side}{n - 1}", 0], latent=[f"code{n}", 0])
    last = len(pictures)
    graph["guide"] = node("CFGGuider", model=["model", 0], positive=[f"yes{last}", 0], negative=[f"no{last}", 0], cfg=1.0)
    return graph


def _wan(prompt: str, picture: str, vae: str) -> dict:
    return {
        "clip": node("CLIPLoader", clip_name="umt5_xxl_int8_convrot.safetensors", type="wan", device="default"),
        "vae": node("VAELoader", vae_name=vae),
        "yes": node("CLIPTextEncode", clip=["clip", 0], text=prompt),
        "no": node("ConditioningZeroOut", conditioning=["yes", 0]),
        "load": node("LoadImage", image=picture),
    }


def fast_graph(prompt: str, picture: str, size: tuple[int, int], frames: int, seed: int, name: str) -> dict:
    """FastWan 2.2 5B, distilled for three steps at 1000, 757 and 522; 24 frames a second."""
    return _wan(prompt, picture, "wan2.2_vae.safetensors") | {
        "model": node("UNETLoader", unet_name="fastwan2.2_ti2v_5b_int8_convrot.safetensors", weight_dtype="default"),
        "begin": node("Wan22ImageToVideoLatent", vae=["vae", 0], width=size[0], height=size[1], length=frames, batch_size=1, start_image=["load", 0]),
        "steps": node("ManualSigmas", sigmas="1.0, 0.757, 0.522, 0.0"),
        "sampler": node("KSamplerSelect", sampler_name="lcm"),
        "draw": node("SamplerCustom", model=["model", 0], add_noise=True, noise_seed=seed, cfg=1.0, positive=["yes", 0], negative=["no", 0],
                     sampler=["sampler", 0], sigmas=["steps", 0], latent_image=["begin", 0]),
    } | _film(["draw", 0], 24, name)


def fine_graph(prompt: str, picture: str, size: tuple[int, int], frames: int, seed: int, name: str) -> dict:
    """Wan 2.2 14B with the four step LoRAs: two steps with each of its halves; 16 frames a second."""
    graph = _wan(prompt, picture, "wan_2.1_vae.safetensors") | {
        "begin": node("WanImageToVideo", positive=["yes", 0], negative=["no", 0], vae=["vae", 0], width=size[0], height=size[1], length=frames,
                      batch_size=1, start_image=["load", 0])}
    for half, start, end, before in (("high", 0, 2, ["begin", 2]), ("low", 2, 4, ["draw-high", 0])):
        graph |= {
            f"model-{half}": node("UNETLoader", unet_name=f"wan2.2_i2v_{half}_noise_14B_fp8_scaled.safetensors", weight_dtype="default"),
            f"lora-{half}": node("LoraLoaderModelOnly", model=[f"model-{half}", 0], strength_model=1.0,
                                 lora_name=f"wan2.2_i2v_lightx2v_4steps_lora_v1_{half}_noise.safetensors"),
            f"shift-{half}": node("ModelSamplingSD3", model=[f"lora-{half}", 0], shift=5.0),
            f"draw-{half}": node("KSamplerAdvanced", model=[f"shift-{half}", 0], add_noise="enable" if half == "high" else "disable", noise_seed=seed,
                                 steps=4, cfg=1.0, sampler_name="euler", scheduler="simple", positive=["begin", 0], negative=["begin", 1],
                                 latent_image=before, start_at_step=start, end_at_step=end,
                                 return_with_leftover_noise="enable" if half == "high" else "disable"),
        }
    return graph | _film(["draw-low", 0], 16, name)


def sharp_graph(clip: str, fps: int, name: str) -> dict:
    """Twice as many frames, then RelayVSR: twice as wide and high, with the detail a clip of that size has."""
    return {
        "load": node("LoadVideo", file=clip),
        "parts": node("GetVideoComponents", video=["load", 0]),
        "smoother": node("FrameInterpolationModelLoader", model_name="rife_v4.25_heavy.safetensors"),
        "smooth": node("FrameInterpolate", interp_model=["smoother", 0], images=["parts", 0], multiplier=2),
        "model": node("UNETLoader", unet_name="relayvsr_x2_lightx2v_int8_convrot.safetensors", weight_dtype="default"),
        "vae": node("VAELoader", vae_name="relayvsr_flash_vae_x2_fp32.safetensors"),
        "begin": node("RelayVSRConditioning", model=["model", 0], images=["smooth", 0]),
        "draw": node("KSampler", model=["model", 0], positive=["begin", 0], negative=["begin", 0], latent_image=["begin", 1], seed=1, steps=1, cfg=1.0,
                     sampler_name="euler", scheduler="simple", denoise=1.0),
        "image": node("VSRDecode", vae=["vae", 0], samples=["draw", 0], images=["smooth", 0], detail=1.0),
    } | _save(["image", 0], 2 * fps, name)


def _film(latent: list, fps: int, name: str) -> dict:
    return {"image": node("VAEDecode", samples=latent, vae=["vae", 0])} | _save(["image", 0], fps, name)


def _save(images: list, fps: int, name: str) -> dict:
    return {
        "film": node("CreateVideo", images=images, fps=float(fps)),
        "out": node("SaveVideo", video=["film", 0], filename_prefix=name, **{"format": "mp4", "format.codec": "h264", "format.codec.encoding": "re-encode", "format.codec.encoding.crf": 12.0}),
    }
