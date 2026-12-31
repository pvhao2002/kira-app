"""Check what a painter sent, and make the small picture for the list."""
import warnings
from pathlib import Path

from PIL import Image

PREVIEW = 640

warnings.simplefilter("error", Image.DecompressionBombWarning)


def check_png(path: Path, size: tuple[int, int]) -> None:
    try:
        with Image.open(path, formats=["PNG"]) as image:
            if image.size != size:
                raise ValueError("wrong size")
            image.load()  # reads it all, so a file that was cut off is noticed
    except (OSError, SyntaxError, Image.DecompressionBombError, Image.DecompressionBombWarning) as e:
        raise ValueError("not a whole PNG") from e


def write_preview(path: Path, out: Path) -> None:
    with Image.open(path) as image:
        small = image.convert("RGB")
        small.thumbnail((PREVIEW, PREVIEW))
        small.save(out, "JPEG", quality=85)
