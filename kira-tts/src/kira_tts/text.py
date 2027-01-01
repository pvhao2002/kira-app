"""What the owner pastes, made ready to be read: cleaned, named and cut into segments."""
import re
import unicodedata
from dataclasses import dataclass

MAX_CHARS = 10_000
SEGMENT_MIN, SEGMENT_MAX = 500, 800
SHORT_SENTENCE = 15
GAP_PARAGRAPH, GAP_SENTENCE, GAP_INSIDE = 0.6, 0.25, 0.15


@dataclass(frozen=True)
class Segment:
    text: str
    gap_after: float


def clean_text(raw: str) -> str:
    text = unicodedata.normalize("NFC", raw).replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[^\S\n]+", " ", text)
    # Control characters, zero-width characters and broken halves of a character.
    text = "".join(c for c in text if c == "\n" or unicodedata.category(c) not in ("Cc", "Cf", "Cs"))
    text = re.sub(r" ?\n ?", "\n", text).strip()
    # A PDF breaks lines in the middle of a sentence; the next line then starts in lower case.
    text = re.sub(r"(?<=[^\n.!?…:])\n(?=(.))", lambda m: " " if m[1].islower() else "\n", text)
    if not _readable(text):
        raise ValueError("Chưa có chữ nào để đọc.")
    if len(text) > MAX_CHARS:
        raise ValueError(f"Bài dài {number(len(text))} ký tự, tối đa {number(MAX_CHARS)}.")
    return text


def split_text(text: str) -> list[Segment]:
    segments: list[Segment] = []
    for piece in _pieces(text):
        last = segments[-1] if segments else None
        if not _readable(piece.text):  # a row of stars or dashes: only its pause counts
            if last:
                segments[-1] = Segment(last.text, max(last.gap_after, piece.gap_after))
            continue
        if last:
            paragraph_end = last.gap_after == GAP_PARAGRAPH
            joined = last.text + ("\n" if paragraph_end else " ") + piece.text
            if len(joined) <= SEGMENT_MAX and not (paragraph_end and len(last.text) >= SEGMENT_MIN):
                segments[-1] = Segment(joined, piece.gap_after)
                continue
        segments.append(piece)
    segments[-1] = Segment(segments[-1].text, 0)
    return segments


def split_sentences(text: str) -> list[Segment]:
    """For a video: one segment for each sentence, so the time of every sentence is known. Very short ones are read with the next."""
    segments: list[Segment] = []
    for piece in _pieces(text):
        last = segments[-1] if segments else None
        if not _readable(piece.text):
            if last:
                segments[-1] = Segment(last.text, max(last.gap_after, piece.gap_after))
        elif last and len(last.text) < SHORT_SENTENCE:
            segments[-1] = Segment(f"{last.text} {piece.text}", piece.gap_after)
        else:
            segments.append(piece)
    segments[-1] = Segment(segments[-1].text, 0)
    return segments


def default_title(text: str) -> str:
    title = ""
    for sentence in _sentences(next(line for line in text.split("\n") if _readable(line))):
        title = f"{title} {sentence}".strip()
        if sum(c.isalpha() for c in title) >= 5:  # "1." or "TP." alone names nothing
            break
    return title if len(title) <= 80 else title[:81].rsplit(" ", 1)[0][:80]


def slugify(title: str) -> str:
    plain = unicodedata.normalize("NFKD", title.lower().replace("đ", "d"))
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")[:60].strip("-") or "bai"


def _pieces(text: str):
    for paragraph in re.split(r"\n+", text.strip()):
        *others, last = _sentences(paragraph)
        for sentence, gap in [*((s, GAP_SENTENCE) for s in others), (last, GAP_PARAGRAPH)]:
            *parts, end = _cut(sentence)
            yield from (Segment(p, GAP_INSIDE) for p in parts)
            yield Segment(end, gap)


def _sentences(paragraph: str) -> list[str]:
    # ponytail: "TP. HCM" counts as an end too; it is only heard when a segment happens to end there.
    return re.split(r"(?<=[.!?…])\s+|(?<=[.!?…][\"'”’»)])\s+", paragraph.strip())


def _cut(sentence: str) -> list[str]:
    parts = []
    while len(sentence) > SEGMENT_MAX:
        window = sentence[: SEGMENT_MAX + 1]
        commas = [m.end() for m in re.finditer(r"[,;:](?=\s)", window) if m.end() >= SEGMENT_MAX // 2]
        at = commas[-1] if commas else window.rfind(" ")
        if at <= 0:
            at = SEGMENT_MAX
        parts.append(sentence[:at].strip())
        sentence = sentence[at:].strip()
    return [*parts, sentence]


def _readable(text: str) -> bool:
    return any(c.isalnum() for c in text)


def number(n: int) -> str:
    return f"{n:,}".replace(",", ".")
