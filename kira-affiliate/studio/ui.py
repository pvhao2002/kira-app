"""The parts of the notebook that differ between Colab and Kaggle, and what is shown in it."""
import os
import re
import shutil
import sys
from dataclasses import replace
from pathlib import Path

from .product import PICTURES, listed
from .script import KINDS, Script


def where() -> str:
    return "kaggle" if os.environ.get("KAGGLE_KERNEL_RUN_TYPE") or Path("/kaggle/working").is_dir() else "colab" if "google.colab" in sys.modules or os.environ.get("COLAB_RELEASE_TAG") else "khac"


def places(name: str, drive: bool = False) -> tuple[Path, Path]:
    """Where programs and models go, and where the results go."""
    place = where()
    if place == "kaggle":  # /kaggle/working is kept, but holds 20 GB only
        return Path("/tmp/kira"), Path("/kaggle/working") / name
    if place == "colab":
        if drive:
            from google.colab import drive as google
            google.mount("/content/drive")
            return Path("/content/kira"), Path("/content/drive/MyDrive/kira-video") / name
        return Path("/content/kira"), Path("/content") / name
    return Path.home() / "kira", Path.cwd() / name


def photos(text: str, folder: Path) -> tuple[list[str], str]:
    """The product's photos, and the presenter's: a file the name of which starts with "nguoi". What the owner typed goes first,
    then an upload (Colab) or the added inputs (Kaggle)."""
    found = listed(text)
    if not found and where() == "colab":
        from google.colab import files
        print("Chọn ảnh sản phẩm (nhiều ảnh cũng được). Ảnh người mẫu của mày, nếu có, đặt tên bắt đầu bằng \"nguoi\".")
        folder.mkdir(parents=True, exist_ok=True)
        for name, body in files.upload().items():
            (folder / Path(name).name).write_bytes(body)
            found.append(str(folder / Path(name).name))
    elif not found and where() == "kaggle":
        found = [str(p) for p in sorted(Path("/kaggle/input").rglob("*")) if p.suffix.lower() in PICTURES]
    person = next((p for p in found if re.match(r"ng(uoi|ười)", Path(p).name.lower())), "")
    return [p for p in found if p != person], person


def show(title: str, file: Path) -> None:
    from IPython.display import HTML, Image, Video, display
    display(HTML(f"<b>{title}</b>"))
    if file.suffix in (".mp4",):
        display(Video(data=small_film(file), embed=True, mimetype="video/mp4", width=270))
    else:
        display(Image(data=_small(file), width=270))


def small_film(file: Path, width: int = 360) -> bytes:
    """What is shown is kept inside the notebook, and some of these files are larger than a browser likes."""
    import subprocess
    import tempfile
    with tempfile.TemporaryDirectory() as folder:
        out = Path(folder) / "xem.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(file), "-vf", f"scale={width}:-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "27",
                        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(out)], stdin=subprocess.DEVNULL, check=True)
        return out.read_bytes()


def _small(file: Path) -> bytes:
    import io

    from PIL import Image
    with Image.open(file) as image:
        image = image.convert("RGB")
        image.thumbnail((540, 960))
        out = io.BytesIO()
        image.save(out, "JPEG", quality=85)
    return out.getvalue()


class Form:
    """The script in boxes. What is in them when the next cell runs is used; nobody has to press anything."""

    def __init__(self, script: Script):
        import ipywidgets as w
        from IPython.display import display
        self.script = script
        box = lambda value, rows, label: w.Textarea(value=value, rows=rows, description=label, layout=w.Layout(width="98%"), style={"description_width": "90px"})
        self.hook = box(script.hook, 1, "Chữ mở đầu")
        self.product = box(script.product, 2, "Sản phẩm")
        self.person = box(script.person, 2, "Người mẫu")
        self.place = box(script.place, 1, "Bối cảnh")
        self.shots = []
        rows = [w.HTML(f"<h3>Kịch bản: {script.kind}</h3>Sửa thẳng trong ô rồi chạy ô tiếp theo. Lời thoại viết tiếng Việt; phần hình và chuyển động để tiếng Anh thì model hiểu đúng hơn."),
                self.hook, self.product, self.person, self.place]
        for n, shot in enumerate(script.shots, 1):
            real = w.Checkbox(value=shot.real, description="Dùng ảnh thật của sản phẩm", indent=False)
            boxes = box(shot.line, 2, "Lời đọc"), box(shot.picture, 3, "Hình"), box(shot.motion, 2, "Chuyển động"), real
            self.shots.append(boxes)
            rows += [w.HTML(f"<b>Cảnh {n}</b>"), *boxes]
        self.caption = box(script.caption, 2, "Bài đăng")
        self.tags = box(" ".join(script.hashtags), 1, "Hashtag")
        display(w.VBox([*rows, w.HTML("<b>Khi đăng</b>"), self.caption, self.tags]))

    def value(self) -> Script:
        text = lambda box: box.value.strip()
        shots = [replace(shot, line=text(line) or shot.line, picture=text(picture) or shot.picture, motion=text(motion) or shot.motion, real=real.value)
                 for shot, (line, picture, motion, real) in zip(self.script.shots, self.shots)]
        return replace(self.script, hook=text(self.hook), product=text(self.product), person=text(self.person), place=text(self.place),
                       shots=shots, caption=text(self.caption), hashtags=text(self.tags).split())


def deliver(folder: Path) -> None:
    """Shows the video and hands over the files."""
    from IPython.display import FileLink, Image, Video, display
    display(Video(data=small_film(folder / "video.mp4", 540), embed=True, mimetype="video/mp4", width=360))
    print("Ở trên là bản xem thử cho nhẹ. Bản nét 1080x1920 nằm trong file tải về.")
    display(Image(data=_small(folder / "anh-bia.jpg"), width=180))
    print((folder / "bai-dang.txt").read_text("utf-8"))
    pack = folder / f"{folder.name}.zip"
    if where() == "colab":
        from google.colab import files
        files.download(str(pack))
    elif where() == "kaggle":
        os.chdir("/kaggle/working")
        display(FileLink(str(pack.relative_to("/kaggle/working"))))
        print("Không bấm được thì mở cột bên phải, mục Output, tải file .zip.")


def check(folder: Path) -> None:
    """Stops early, with words, when this machine cannot do it."""
    from .comfy import Stopped, graphics_cards
    cards = graphics_cards()
    if not cards:
        raise Stopped({"kaggle": "Chưa bật GPU. Cột bên phải: Session options > Accelerator > GPU T4 x2. Bật luôn Internet ở đó.",
                       "colab": "Chưa bật GPU. Menu Runtime > Change runtime type > T4 GPU > Save, rồi Run all lại."}.get(where(), "Máy này không có card NVIDIA."))
    folder.mkdir(parents=True, exist_ok=True)
    print(f"Có {cards} GPU, ổ đĩa còn {shutil.disk_usage(folder).free / 1e9:.0f} GB.")


assert KINDS
