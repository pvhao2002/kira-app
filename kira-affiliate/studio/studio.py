"""One product from its photos to the finished video. Everything made is kept under a name that says what it was made from, so a step
that was done is not done again, and a changed line or prompt makes only its own parts new."""
import hashlib
import json
import math
import re
import shutil
import unicodedata
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from . import comfy, montage, script as scripts
from .comfy import Engine, Stopped
from .product import Product, clean_picture, fetch_pictures
from .script import Script
from .voice import Voice

PICTURE = (768, 1360)
MAX_PHOTOS = 3  # of the product, in one picture; more only makes it slower


@dataclass(frozen=True)
class Quality:
    models: dict
    graph: Callable
    size: tuple[int, int]
    fps: int
    longest: int  # frames
    sharpen: bool


QUALITIES = {
    "Đẹp": Quality(comfy.FINE, comfy.fine_graph, (544, 960), 16, 81, True),
    "Nháp nhanh": Quality(comfy.FAST, comfy.fast_graph, (704, 1280), 24, 121, False),
}


class Studio:
    def __init__(self, folder: Path, engine: Engine, voice: Voice, quality: str = "Đẹp", say: Callable[[str], None] = print,
                 show: Callable[[str, Path], None] = lambda title, file: None):
        self.folder, self.engine, self.voice, self.say, self.show = folder, engine, voice, say, show
        self.quality = QUALITIES[quality]
        self.product, self.photos, self.person, self.script = Product(), [], None, None
        self.parts = folder / "cac-buoc"
        self.parts.mkdir(parents=True, exist_ok=True)

    # ------------------------------------------------ what it is about

    def about(self, product: Product, person: str = "") -> None:
        photos = fetch_pictures(product.pictures, self.parts / "san-pham", self.say, MAX_PHOTOS)
        if not photos:
            raise Stopped("Chưa có ảnh sản phẩm nào dùng được. Thêm ít nhất 1 ảnh vào ô ANH_SAN_PHAM rồi chạy lại.")
        if person:
            self.person = fetch_pictures([person], self.parts / "nguoi", self.say, 1)[0] if Path(person).exists() or "://" in person else None
            if not self.person:
                raise Stopped(f"Không thấy ảnh người mẫu: {person}")
        self.product, self.photos = product, photos

    # ------------------------------------------------ the steps

    def write(self, kind: str, shots: int, wish: str = "", tone: str = "", real_photo: bool = True, again: int = 0) -> Script:
        question = scripts.ask(self.product, kind, shots, bool(self.person), wish, tone)
        file = self._file("kich-ban", "json", question, again, *self.photos)
        if not file.exists():
            self.engine.need(comfy.WRITER, say=self.say)
            names = [self._lend(p) for p in self.photos]
            def answer(attempt: int) -> str:
                self.say("Đang xem ảnh và viết kịch bản…" if not attempt else "Viết lại, bản trước chưa đúng khuôn…")
                found = []
                self.engine.run([comfy.write_graph(question, scripts.SYSTEM, names, 1000 * again + attempt + 1)], lambda n, texts: found.extend(texts), self.say)
                return str(found[0])
            try:
                made = scripts.write(answer, kind, shots, bool(self.person))
            except ValueError as e:
                raise Stopped(str(e)) from None
            self._save(file, made)
        self.script = Script.of(json.loads(file.read_text("utf-8")))
        if real_photo:
            scripts.show_photo(self.script, len(self.photos))
        return self.script

    def read(self, voice: str, recording: str = "") -> list[Path]:
        """The voice comes before the pictures: it says how long each clip has to be."""
        files = [self._file("giong", "flac", shot.line, voice, Path(recording) if recording else "") for shot in self._script().shots]
        missing = [(shot.line, file) for shot, file in zip(self.script.shots, files) if not file.exists()]
        if missing:
            self.say(f"Đang đọc {len(missing)} câu…")
            self.engine.stop()
            self.voice.read(missing, voice, recording)
        self.lines = files
        return files

    def draw(self) -> list[Path]:
        script = self._script()
        person = self.person
        if not person:
            prompt = scripts.person_prompt(script)
            person = self._file("nguoi-mau", "png", prompt, self._again("nguoi-mau"))
            self._run([(person, lambda name: comfy.paint_graph(prompt, [], PICTURE, self._seed(person), name))], "Vẽ người mẫu", comfy.PAINTER)
        jobs, files = [], []
        for n, shot in enumerate(script.shots, 1):
            if shot.real:
                files.append(self.photos[(n - 2) % len(self.photos)])
                continue
            prompt = scripts.picture_prompt(script, shot, len(self.photos))
            file = self._file(f"anh-{n}", "png", prompt, self._again(f"anh-{n}"), person, *self.photos)
            files.append(file)
            jobs.append((file, lambda name, prompt=prompt, file=file: comfy.paint_graph(prompt, [self._lend(p) for p in (person, *self.photos)], PICTURE, self._seed(file), name)))
        self._run(jobs, "Vẽ ảnh cảnh", comfy.PAINTER)
        self.pictures = files
        return files

    def film(self) -> list[Path]:
        script, q = self._script(), self.quality
        rough, files = [], []
        for n, (shot, picture, line) in enumerate(zip(script.shots, self.pictures, self.lines), 1):
            if shot.real:
                files.append(picture)
                continue
            prompt = scripts.motion_prompt(script, shot)
            frames = frames_for(montage.length(line) + montage.GAP + 0.1, q.fps, q.longest)
            file = self._file(f"clip-{n}", "mp4", prompt, self._again(f"clip-{n}"), picture, q.size, frames, q.fps)
            rough.append((file, lambda name, prompt=prompt, picture=picture, frames=frames, file=file:
                          q.graph(prompt, self._lend(picture), q.size, frames, self._seed(file), name)))
            files.append(file)
        self._run(rough, "Quay clip", q.models)
        if q.sharpen:
            sharp = {file: self._file(f"net-{file.stem}", "mp4", file) for file, _ in rough}
            self._run([(to, lambda name, file=file: comfy.sharp_graph(self._lend(file), q.fps, name)) for file, to in sharp.items()], "Làm nét clip", comfy.SHARPENER)
            files = [sharp.get(f, f) for f in files]
        self.clips = files
        return files

    def finish(self, music: str = "", labelled: bool = True) -> Path:
        script = self._script()
        self.engine.stop()  # its memory is needed here
        if music and not Path(music).exists():
            raise Stopped(f"Không thấy file nhạc {music}")
        film = self.folder / "video.mp4"
        seconds = montage.montage(self.clips, [(file, shot.line) for file, shot in zip(self.lines, script.shots)], film, script.hook, labelled,
                                  Path(music) if music else None, self.say)
        montage.cover(film, self.folder / "anh-bia.jpg")
        (self.folder / "bai-dang.txt").write_text(scripts.post_text(script, self.product, labelled), "utf-8")
        with zipfile.ZipFile(self.folder / f"{self.folder.name}.zip", "w") as file:
            for name in ("video.mp4", "anh-bia.jpg", "bai-dang.txt"):
                file.write(self.folder / name, name)
        self.say(f"Xong: video {seconds:.0f} giây, 1080x1920.")
        return film

    def redo(self, shot: int, what: str) -> None:
        """Throws the dice again for the picture (and with it the clip) or only the clip of one shot; shot 0 is the presenter."""
        if not 0 <= shot <= len(self._script().shots):
            raise Stopped(f"Kịch bản chỉ có {len(self.script.shots)} cảnh.")
        key = "nguoi-mau" if shot == 0 else f"{'anh' if what == 'Ảnh' else 'clip'}-{shot}"
        seeds = self._seeds() | {key: self._again(key) + 1}
        (self.parts / "lam-lai.json").write_text(json.dumps(seeds))

    # ------------------------------------------------ how

    def _script(self) -> Script:
        if not self.script:
            raise Stopped("Chưa có kịch bản: chạy ô Viết kịch bản trước.")
        return self.script

    def _save(self, file: Path, made: Script) -> None:
        file.write_text(json.dumps(made.asdict(), ensure_ascii=False, indent=1), "utf-8")

    def _run(self, jobs: list[tuple[Path, Callable[[str], dict]]], what: str, models: dict) -> None:
        """Each job is the file to make and the workflow that makes it. What is there already is only shown."""
        todo = [(file, graph) for file, graph in jobs if not file.exists()]
        done = len(jobs) - len(todo)
        for file, _ in jobs:
            if file.exists():
                self.show(file.stem.rsplit("-", 1)[0], file)
        if not todo:
            return
        self.engine.need(models, say=self.say)
        self.say(f"{what}: còn {len(todo)}/{len(jobs)}…")
        def keep(n: int, found: list) -> None:
            nonlocal done
            file = todo[n][0]
            shutil.move(found[0], file.with_suffix(".part"))
            file.with_suffix(".part").rename(file)
            done += 1
            self.say(f"{what}: {done}/{len(jobs)}")
            self.show(file.stem.rsplit("-", 1)[0], file)
        self.engine.run([graph(f"{self.folder.name}/{file.stem}") for file, graph in todo], keep, self.say)

    def _lend(self, file: Path) -> str:
        """Puts a file where ComfyUI may read it, under a name that changes with what is in it."""
        name = f"{_mark(file)}{file.suffix}"
        self.engine.put.mkdir(parents=True, exist_ok=True)
        if not (self.engine.put / name).exists():
            shutil.copyfile(file, self.engine.put / name)
        return name

    def _file(self, kind: str, ending: str, *made_from) -> Path:
        mark = hashlib.sha256("\0".join(_mark(x) if isinstance(x, Path) else repr(x) for x in made_from).encode()).hexdigest()[:10]
        return self.parts / f"{kind}-{mark}.{ending}"

    def _seeds(self) -> dict[str, int]:
        file = self.parts / "lam-lai.json"
        return json.loads(file.read_text()) if file.exists() else {}

    def _again(self, key: str) -> int:
        return self._seeds().get(key, 0)

    def _seed(self, file: Path) -> int:
        return int(file.stem.rsplit("-", 1)[1], 16)


def frames_for(seconds: float, fps: int, longest: int) -> int:
    """Wan makes 4n + 1 frames. A line that is longer than a clip can be is filled by slowing the clip."""
    return min(longest, max(4 * math.ceil(seconds * fps / 4) + 1, 2 * fps + 1))


def slug(text: str) -> str:
    plain = unicodedata.normalize("NFD", text.lower().replace("đ", "d")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")[:50].strip("-") or "san-pham"


def _mark(file: Path) -> str:
    return hashlib.sha256(file.read_bytes()).hexdigest()[:16]


__all__ = ["Studio", "Stopped", "QUALITIES", "slug", "clean_picture"]
