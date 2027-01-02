"""What is known about the product: from its page, from the owner, and the photos."""
import html
import json
import re
import shutil
import urllib.parse
import urllib.request
from collections.abc import Iterable
from dataclasses import asdict, dataclass, field
from html.parser import HTMLParser
from pathlib import Path

from PIL import Image, ImageOps

AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
PICTURES = (".jpg", ".jpeg", ".png", ".webp", ".bmp", ".jfif", ".avif")
MAX_PAGE, MAX_PICTURE = 5_000_000, 30_000_000
SHOPS = {"shopee", "lazada", "tiktok", "tiki", "sendo", "tiktok shop", "shopee việt nam", "lazada.vn", "verify", "just a moment...", "access denied", "login"}


@dataclass
class Product:
    link: str = ""
    name: str = ""
    price: str = ""
    about: str = ""
    pictures: list[str] = field(default_factory=list)  # addresses or files

    def asdict(self) -> dict:
        return asdict(self)


class _Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta, self.data, self.title, self._in = {}, [], "", ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and a.get("content"):
            self.meta.setdefault((a.get("property") or a.get("name") or a.get("itemprop") or "").lower(), a["content"].strip())
        self._in = "ld" if tag == "script" and a.get("type") == "application/ld+json" else tag
        if self._in == "ld":
            self.data.append("")

    def handle_endtag(self, tag):
        self._in = ""

    def handle_data(self, data):
        if self._in == "ld":
            self.data[-1] += data
        elif self._in == "title":
            self.title += data


def read_page(text: str, address: str) -> Product:
    """Shops describe a product for search engines; only that is read, not how the page looks."""
    page = _Page()
    page.feed(text)
    found = next((d for blob in page.data for d in _things(blob) if "Product" in _list(d.get("@type"))), {})
    offer = next(iter(_list(found.get("offers"))), None) or {}
    offer = offer if isinstance(offer, dict) else {}
    price = offer.get("price") or offer.get("lowPrice") or page.meta.get("product:price:amount") or page.meta.get("og:price:amount") or ""
    currency = offer.get("priceCurrency") or page.meta.get("product:price:currency") or page.meta.get("og:price:currency") or "VND"
    pictures = [p.get("url", "") if isinstance(p, dict) else p for p in _list(found.get("image")) or _list(page.meta.get("og:image"))]
    name = _plain(found.get("name") or page.meta.get("og:title") or page.title)
    about = _plain(found.get("description") or page.meta.get("og:description") or page.meta.get("description") or "")
    return Product(address, "" if name.lower() in SHOPS else name, money(price, currency), about[:1500],
                   [urllib.parse.urljoin(address, p) for p in pictures if isinstance(p, str) and p][:6])


def read_link(link: str) -> tuple[Product, str]:
    """The product, and what the owner has to know about it. Never fails: shops often show nothing to a program."""
    link = link.strip()
    if not link:
        return Product(), ""
    if not link.startswith(("http://", "https://")):
        link = "https://" + link
    try:
        body, final = _get(link, MAX_PAGE)
        product = read_page(body.decode("utf-8", "replace"), final)
    except Exception as e:  # whatever it was, the owner can type what the page says
        product, final = Product(link), link
        note = f"Không mở được link ({type(e).__name__})."
    else:
        note = ""
    product.link = link
    product.name = product.name or name_in(final) or name_in(link)
    missing = [what for what, has in (("tên", product.name), ("giá", product.price), ("mô tả", product.about), ("ảnh", product.pictures)) if not has]
    if missing:
        note = f"{note} Trang này không cho đọc {', '.join(missing)}: điền tay ở ô Sản phẩm.".strip()
    return product, note


def name_in(link: str) -> str:
    """Shopee, Lazada and Tiki write the name into the address."""
    path = urllib.parse.unquote(urllib.parse.urlsplit(link).path)
    last = max(path.split("/"), key=len, default="")
    last = re.sub(r"(\.html?$)|(-i\.\d+\.\d+$)|(-i\d+(-s\d+)?(\.html)?$)|(-p\d+(\.html)?$)", "", re.sub(r"\.html?$", "", last))
    words = [w for w in re.split(r"[-_+\s]+", last) if w]
    return " ".join(words) if len(words) >= 3 and not last.isdigit() else ""


def money(price, currency: str = "VND") -> str:
    text = str(price).strip()
    if not re.fullmatch(r"\d+([.,]\d+)?", text):
        return text
    number = float(text.replace(",", "."))
    if currency.upper() != "VND":
        return f"{number:g} {currency.upper()}"
    return f"{number:,.0f}".replace(",", ".") + "đ" if number >= 1000 else ""


def merge(product: Product, name: str = "", price: str = "", about: str = "", pictures: Iterable[str] = ()) -> Product:
    """What the owner wrote goes before what the page says."""
    return Product(product.link, name.strip() or product.name, str(price).strip() or product.price,
                   "\n".join(t for t in (about.strip(), product.about) if t), [*pictures] or product.pictures)


def listed(text: str) -> list[str]:
    """Addresses or files, one on each line or with commas between them."""
    return [p for p in (part.strip().strip("\"'") for part in re.split(r"\n|,(?=\s|https?://|/|$)", text)) if p]


def fetch_pictures(where: Iterable[str], folder: Path, say=print, most: int = 4) -> list[Path]:
    """Copies the photos as upright JPEGs no side of which is over 1536."""
    folder.mkdir(parents=True, exist_ok=True)
    kept = []
    for place in where:
        if len(kept) == most:
            break
        raw = folder / "raw"
        try:
            if place.startswith(("http://", "https://")):
                raw.write_bytes(_get(place, MAX_PICTURE)[0])
            else:
                shutil.copyfile(place, raw)
            kept.append(clean_picture(raw, folder / f"{len(kept) + 1}.jpg"))
        except Exception as e:  # one bad photo must not stop the others
            say(f"Bỏ qua ảnh {place[-60:]}: {'không tìm thấy' if isinstance(e, FileNotFoundError) else 'không mở được'}")
        finally:
            raw.unlink(missing_ok=True)
    return kept


def clean_picture(source: Path, to: Path) -> Path:
    with Image.open(source) as image:
        image = ImageOps.exif_transpose(image)
        if image.mode in ("RGBA", "LA", "P"):
            image = image.convert("RGBA")
            image = Image.alpha_composite(Image.new("RGBA", image.size, "white"), image)
        image = image.convert("RGB")
        image.thumbnail((1536, 1536))
        image.save(to, quality=95)
    return to


def _get(address: str, most: int) -> tuple[bytes, str]:
    request = urllib.request.Request(_ascii(address), headers={"User-Agent": AGENT, "Accept-Language": "vi,en;q=0.8", "Accept": "*/*"})
    with urllib.request.urlopen(request, timeout=30) as answer:
        body = answer.read(most + 1)
        if len(body) > most:
            raise ValueError("too large")
        return body, answer.url


def _ascii(address: str) -> str:
    parts = urllib.parse.urlsplit(address)
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc.encode("idna").decode(), urllib.parse.quote(parts.path, "/%:@+,;=~!$&'()*"),
                                    urllib.parse.quote(parts.query, "=&%/:+,;@?~!$'()*"), ""))


def _things(blob: str) -> list[dict]:
    try:
        data = json.loads(blob)
    except ValueError:
        return []
    found = []
    for item in _list(data):
        if isinstance(item, dict):
            found += [item, *(g for g in _list(item.get("@graph")) if isinstance(g, dict))]
    return found


def _list(value) -> list:
    return value if isinstance(value, list) else [] if value is None else [value]


def _plain(text) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(str(text)))).strip()
