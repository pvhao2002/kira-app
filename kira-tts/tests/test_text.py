import pytest

from kira_tts.text import clean_text, default_title, slugify, split_sentences, split_text

SENTENCE = "Hôm nay trời đẹp, mình đi dạo quanh hồ rồi ghé quán cà phê đầu ngõ. "
P600 = ("Câu này dài đúng năm mươi ký tự để dễ đếm số lượng. " * 12).strip()
P1500 = (SENTENCE * 22).strip()


def words(text):
    return "".join(text.split())


def test_pasted_text_is_normalised():
    assert clean_text("Tie\u0302\u0301ng\u00a0Vie\u0323\u0302t\u200b\r\n") == "Tiếng Việt"


@pytest.mark.parametrize("raw", ["", "  \n", "!!! ... 🙂"])
def test_nothing_to_read_is_refused(raw):
    with pytest.raises(ValueError, match="Chưa có chữ nào"):
        clean_text(raw)


def test_limit():
    assert len(clean_text("a" * 10_000)) == 10_000
    with pytest.raises(ValueError, match="10.001"):
        clean_text("a" * 10_001)


@pytest.mark.parametrize("text", [
    SENTENCE * 60, "từ " * 1600, "x" * 900, (SENTENCE * 9 + "\n\n") * 5, "một, hai; ba " * 200, "Ngắn."])
def test_segments_fit_and_lose_nothing(text):
    text = clean_text(text)
    segments = split_text(text)
    assert all(0 < len(s.text) <= 800 for s in segments)
    assert words("".join(s.text for s in segments)) == words(text)
    assert segments[-1].gap_after == 0


def test_gaps_follow_the_boundary():
    assert [s.gap_after for s in split_text(P600 + "\n\n" + P600)] == [0.6, 0]
    assert split_text(P1500)[0].gap_after == 0.25
    assert split_text("từ " * 500)[0].gap_after == 0.15


def test_short_paragraphs_are_packed():
    assert len(split_text("Một dòng ngắn.\n" * 20)) == 1


def test_every_segment_has_something_to_read():
    for text in (P600 + "\n\n***\n\n" + P600, "***\n\n" + P600, P600 + "\n\n" + "-" * 700 + "\n\n" + P600):
        segments = split_text(text)
        assert all(any(c.isalnum() for c in s.text) and len(s.text) <= 800 for s in segments)


def test_title_and_slug():
    assert slugify("Đường về nhà: Chương 1!") == "duong-ve-nha-chuong-1"
    assert slugify("🙂") == "bai"
    assert len(slugify("rất dài " * 40)) <= 60
    assert default_title("Xin chào. Câu hai.") == "Xin chào."
    assert default_title("***\n1. Giới thiệu sản phẩm. Phần hai.") == "1. Giới thiệu sản phẩm."
    assert default_title("TP. Hồ Chí Minh hôm nay mưa.\nDòng sau.") == "TP. Hồ Chí Minh hôm nay mưa."
    long = default_title("từng chữ một " * 30)
    assert len(long) <= 80 and not long.endswith(" ")


def test_lines_wrapped_by_a_pdf_are_joined():
    assert clean_text("Trời hôm nay\nrất đẹp.\nMình đi chơi.") == "Trời hôm nay rất đẹp.\nMình đi chơi."


def test_broken_characters_can_be_stored():
    clean_text("chữ \ud800 hỏng").encode("utf-8")


def test_for_a_video_every_sentence_is_its_own():
    parts = split_sentences("Ê! Nhìn nè. Cái này hay lắm đó nha.\n***\nMua đi, đừng chờ nữa nhé các bạn.")
    assert [p.text for p in parts] == ["Ê! Nhìn nè. Cái này hay lắm đó nha.", "Mua đi, đừng chờ nữa nhé các bạn."]
    assert [p.gap_after for p in parts] == [0.6, 0]
