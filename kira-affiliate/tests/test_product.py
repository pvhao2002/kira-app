import io

import pytest
from PIL import Image

from studio import product
from studio.product import Product, clean_picture, fetch_pictures, listed, merge, money, name_in, read_link, read_page

PAGE = """<html><head><title>Áo thun nam | Shop</title><meta property="og:image" content="/a.jpg">
<script type="application/ld+json">{"@graph":[{"@type":"BreadcrumbList"},{"@type":"Product","name":"Áo thun &amp; cotton",
"description":"<p>Vải 100% cotton</p>","image":["https://x.vn/1.jpg","/2.jpg"],"offers":{"@type":"Offer","price":"159000.00","priceCurrency":"VND"}}]}</script></head></html>"""


def test_a_page_that_describes_its_product():
    found = read_page(PAGE, "https://x.vn/p/1")
    assert (found.name, found.price, found.about) == ("Áo thun & cotton", "159.000đ", "Vải 100% cotton")
    assert found.pictures == ["https://x.vn/1.jpg", "https://x.vn/2.jpg"]


def test_a_page_with_only_what_is_shown_when_it_is_shared():
    found = read_page('<meta property="og:title" content="Nồi cơm"><meta property="og:image" content="//c.vn/n.jpg"><script type="application/ld+json">{bad</script>', "https://x.vn/p")
    assert (found.name, found.price, found.pictures) == ("Nồi cơm", "", ["https://c.vn/n.jpg"])


@pytest.mark.parametrize("offers", ['[]', '"x"', '[null]', '{"price":null}'])
def test_odd_offers_do_not_stop_it(offers):
    assert read_page(f'<script type="application/ld+json">{{"@type":"Product","name":"A","offers":{offers}}}</script>', "https://x.vn").name == "A"


def test_a_shop_that_shows_nothing_to_programs(monkeypatch):
    link = "https://shopee.vn/Áo-thun-nam-cotton-4-chiều-i.123456.7891011?sp_atk=1"
    monkeypatch.setattr(product, "_get", lambda *a: (b"<title>Shopee</title>", link))
    found, note = read_link(link)
    assert found.name == "Áo thun nam cotton 4 chiều" and "giá, mô tả, ảnh" in note


def test_a_link_that_does_not_open(monkeypatch):
    def refuse(*a):
        raise OSError
    monkeypatch.setattr(product, "_get", refuse)
    found, note = read_link("s.shopee.vn/abc")
    assert found.link == "https://s.shopee.vn/abc" and "Không mở được link" in note and not found.name
    assert read_link("") == (Product(), "")


@pytest.mark.parametrize("link,name", [
    ("https://www.lazada.vn/products/noi-chien-khong-dau-5l-i2345678-s987654.html", "noi chien khong dau 5l"),
    ("https://tiki.vn/sach-nha-gia-kim-p378448.html?spid=1", "sach nha gia kim"),
    ("https://vt.tiktok.com/ZS123abc/", ""), ("https://shopee.vn/product/123/456", "")])
def test_the_name_in_an_address(link, name):
    assert name_in(link) == name


def test_money():
    assert [money(159000), money("45.5", "USD"), money("45k"), money(""), money("0")] == ["159.000đ", "45.5 USD", "45k", "", ""]


def test_what_the_owner_wrote_goes_first():
    page = Product("l", "Tên dài", "1đ", "trang", ["a"])
    assert merge(page, "Ngắn", "", "tao viết", ["b"]) == Product("l", "Ngắn", "1đ", "tao viết\ntrang", ["b"])
    assert merge(page).pictures == ["a"]


def test_a_list_of_photos():
    assert listed("https://a.vn/1.jpg, https://a.vn/2,w_3.jpg\n/content/ảnh 1.png\n\n") == ["https://a.vn/1.jpg", "https://a.vn/2,w_3.jpg", "/content/ảnh 1.png"]
    assert listed(" ") == []


def test_photos_are_made_alike_and_a_bad_one_is_left_out(tmp_path):
    big = Image.new("RGBA", (3000, 2000), (0, 0, 0, 0))
    big.save(tmp_path / "trong.png")
    turned = Image.new("RGB", (100, 50), "red")
    exif = turned.getexif()
    exif[274] = 6
    turned.save(tmp_path / "xoay.jpg", exif=exif)
    (tmp_path / "hong.jpg").write_text("x")
    said = []
    made = fetch_pictures([str(tmp_path / n) for n in ("hong.jpg", "trong.png", "khong-co.jpg", "xoay.jpg")], tmp_path / "ra", said.append)
    assert [Image.open(p).size for p in made] == [(1536, 1024), (50, 100)]
    assert Image.open(made[0]).getpixel((5, 5)) == (255, 255, 255)  # see-through is white, not black
    assert len(said) == 2 and "không mở được" in said[0] and "không tìm thấy" in said[1]


def test_a_photo_can_replace_itself(tmp_path):
    Image.new("RGB", (10, 10)).save(tmp_path / "a.png")
    assert clean_picture(tmp_path / "a.png", tmp_path / "a.jpg").exists() and io
