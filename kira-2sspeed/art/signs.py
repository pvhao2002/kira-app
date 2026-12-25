"""Shop signs. Every name is made up or a plain word for what is sold; no real brand appears."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from tools import FONTS

TYPE = {'sans': 'be-vietnam-pro-900', 'thin': 'be-vietnam-pro-700', 'block': 'anton-400', 'fun': 'bungee-400', 'script': 'lobster-400', 'brush': 'pacifico-400',
        'tall': 'oswald-600', 'serif': 'playfair-display-700', 'round': 'baloo-2-700', 'hand': 'patrick-hand-400', 'cond': 'barlow-condensed-700', 'pen': 'dancing-script-700', 'nhat': 'dela-gothic-one-400', 'but': 'yuji-boku-400'}

# (big line, small line, background, letters, second colour, face)
SHOPS = [
    ('PHỞ BÀ TƯ', 'Bò tái - nạm - gầu', 0xc8161d, 0xffe9a8, 0xffffff, 'sans'), ('BÁNH MÌ', 'Thịt nguội - Chả lụa - Trứng ốp la', 0xf2b01e, 0xb3121a, 0x3a1a08, 'fun'),
    ('Cà Phê Vợt', 'Sữa đá - Bạc xỉu', 0x3b2416, 0xf3dfb8, 0xd9a35a, 'script'), ('TRÀ SỮA MÂY', 'Mua 2 tặng 1', 0xf6b8c8, 0x7a2740, 0xffffff, 'round'),
    ('MAY ĐO ÁO DÀI', 'Lụa tơ tằm - Gấm', 0x7a1030, 0xf7dca0, 0xf7dca0, 'serif'), ('NHÀ THUỐC', 'Bán thuốc theo đơn', 0x0b7a4b, 0xffffff, 0xd8f2e4, 'sans'),
    ('VÀNG BẠC ĐÁ QUÝ', 'Kim Ngân', 0xb8121b, 0xffd75a, 0xffd75a, 'serif'), ('ĐIỆN THOẠI', 'Sửa nhanh lấy liền', 0x1246a8, 0xffffff, 0xffd23a, 'sans'),
    ('HẢI SẢN TƯƠI', 'Nướng - Hấp - Lẩu', 0x0f5c8f, 0xffffff, 0xffc93a, 'tall'), ('BÚN CHẢ', 'Que tre - Nem cua bể', 0x9c1c14, 0xfff1c9, 0xffd070, 'block'),
    ('KHÁCH SẠN SAO MAI', 'HOTEL', 0x14284b, 0xffd98a, 0xffffff, 'serif'), ('Tiệm Hoa Tháng Ba', 'Hoa tươi mỗi ngày', 0xf3efe6, 0x4d6b3c, 0xc0567a, 'pen'),
    ('TẠP HÓA CÔ BA', 'Nước ngọt - Bánh kẹo - Gạo', 0x1c7d3c, 0xfff25e, 0xffffff, 'sans'), ('SALON TÓC MỸ', 'Cắt - Uốn - Nhuộm', 0x1c1c20, 0xff5d8f, 0xffffff, 'brush'),
    ('GIÀY DA THỦ CÔNG', 'Đóng theo số chân', 0x3a2a20, 0xe9cfa0, 0xe9cfa0, 'cond'), ('MẮT KÍNH 24', 'Đo mắt miễn phí', 0xffffff, 0x12407f, 0xd32028, 'sans'),
    ('CƠM TẤM SƯỜN', 'Bì - Chả - Trứng', 0xffcf2a, 0x9a1410, 0x9a1410, 'sans'), ('NHÀ SÁCH GIẤY MỚI', 'Sách - Văn phòng phẩm', 0x0c5a5a, 0xffffff, 0xffd98a, 'thin'),
    ('XÔI YẾN', 'Mặn - Ngọt', 0xf4e8cf, 0xa3261a, 0x3a1a08, 'hand'), ('CHẢ CÁ PHỐ', 'Từ sáng tới khuya', 0x274a1e, 0xf8e2a0, 0xffffff, 'serif'),
    ('LỤA HÀNG ĐÀO', 'Khăn - Áo - Vải', 0x6c1226, 0xfbe6b2, 0xfbe6b2, 'serif'), ('KEM CỐM PHỐ', 'Cốm - Đậu xanh - Dừa', 0xe8f3f2, 0x0d6a74, 0xd1495b, 'round'),
    ('SỬA XE - RỬA XE', 'Vá nhanh - Thay nhớt', 0xffd21f, 0x17181a, 0xc8161d, 'block'), ('NEM CHUA RÁN', 'Trà chanh', 0xe85a1a, 0xffffff, 0xfff0a8, 'fun'),
    ('BÁNH CUỐN NÓNG', 'Chả quế - Ruốc tôm', 0xffffff, 0xb3121a, 0x2d2d2d, 'sans'), ('ĐÈN LỒNG', 'Đồ trang trí', 0xa3141c, 0xffdf7a, 0xffdf7a, 'brush'),
]
# The Japanese quarter in District 1: what is served, no name of any house. Written downwards on a tall board.
NHAT = [
    ('居酒屋', 'Quán nhậu kiểu Nhật', 0x2a1712, 0xffe2a8, 0xe8552e, 'but'), ('らーめん', 'Mì ramen - Sủi cảo', 0xb3161a, 0xffffff, 0xffd98a, 'nhat'), ('寿司', 'Sushi - Sashimi', 0x14233f, 0xffffff, 0xf3c56a, 'but'),
    ('焼き鳥', 'Gà xiên nướng than', 0x1c1210, 0xffb04a, 0xffffff, 'nhat'), ('カラオケ', 'Phòng riêng - Mở khuya', 0x1b0f3a, 0xff5fc0, 0x6fe8ff, 'nhat'), ('うどん', 'Mì udon - Tempura', 0xf1e6cf, 0x2a1712, 0xb3161a, 'but'),
    ('天ぷら', 'Tôm rau chiên giòn', 0xe8d9b4, 0x9c1c14, 0x2a1712, 'but'), ('焼肉', 'Thịt nướng tại bàn', 0x0f0d0d, 0xff4a2a, 0xffd98a, 'nhat'), ('抹茶', 'Trà xanh - Kem', 0x2f5a34, 0xf4f0d8, 0xd9e8a8, 'but'),
    ('酒場', 'Sake - Bia tươi', 0x5a1414, 0xffe9c0, 0xffb52e, 'but'), ('おでん', 'Lẩu Nhật - Rượu ấm', 0x21303a, 0xffd070, 0xffffff, 'nhat'), ('海鮮', 'Hải sản tươi mỗi sáng', 0x0c4a6e, 0xffffff, 0xffd98a, 'but'),
]
BARS = [
    ('BIA HƠI 99', 'Fresh beer', 0x120a14, 0xffb52e, 0xff3b6b, 'fun'), ('BAR ĐÈN MÀU', 'Live music', 0x0b0716, 0xff39c8, 0x32e0ff, 'round'), ('ỐC ĐÊM', 'Mở tới 4 giờ sáng', 0x170b08, 0xff6a2a, 0xffe25a, 'block'),
    ('KARAOKE SAO', 'VIP', 0x0a0a22, 0x35d6ff, 0xff4fd8, 'fun'), ('PUB HẺM 7', 'Cocktail - Beer', 0x081410, 0x4dff9a, 0xffffff, 'tall'), ('MỲ CAY 5 CẤP', 'Hot & spicy', 0x1a0606, 0xff3b2a, 0xffd23a, 'sans'),
    ('HOSTEL BA LÔ', '24/7', 0x0c1020, 0xffe14a, 0x59b7ff, 'round'), ('TATTOO', 'Xăm nghệ thuật', 0x0c0c0e, 0xffffff, 0xff355e, 'block'), ('TRÀ CHANH', 'Giã tay', 0x0b1713, 0x7dffb0, 0xffb3e0, 'brush'),
    ('SÂN THƯỢNG', 'Rooftop', 0x120820, 0xb77bff, 0x4ff0ff, 'script'), ('BÁNH TRÁNG NƯỚNG', 'Trứng cút - Phô mai', 0x1c0f04, 0xffc23a, 0xff5a3a, 'sans'), ('SPORTS BAR', 'Bóng đá - Bi-a', 0x06121c, 0x3affea, 0xffffff, 'cond'),
]


def rgb(c):
    return (c >> 16) & 255, (c >> 8) & 255, c & 255


def font(face, size):
    return ImageFont.truetype(str(FONTS / f'{TYPE[face]}.ttf'), max(6, int(size)))


def fit(text, face, w, h):
    s = max(h, 6)
    while True:
        f = font(face, s)
        b = f.getbbox(text)
        if s < 7:
            return f, b
        if b[2] - b[0] <= w and b[3] - b[1] <= h * 1.05:
            return f, b
        s *= 0.94


def sign(shop, w, h, neon=False, phone=True):
    """A board of w x h pixels."""
    big, small, bg, fg, second, face = shop
    board = np.array(rgb(bg))
    if neon and board.max() > 110:      # lit from inside a pale board would only be a white patch
        board = (board * 84 / board.max()).astype(int)
    k = 2
    W, H = w * k, h * k
    im = Image.new('RGB', (W, H), tuple(board.tolist()))
    d = ImageDraw.Draw(im)
    tall = h > w * 1.15
    if not neon:      # printed boards: a lighter band, a frame
        g = np.asarray(im).astype(float) * np.linspace(1.10, 0.90, H)[:, None, None]
        im = Image.fromarray(np.clip(g, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(im)
        d.rectangle([H * 0.03 if not tall else W * 0.04] * 2 + [W - (H * 0.03 if not tall else W * 0.04), H - (H * 0.03 if not tall else W * 0.04)], outline=rgb(second), width=max(2, int(min(W, H) * 0.02)))
    if tall:
        big = big.replace('ー', '｜')      # written downwards the long vowel stands upright
        words = big.split(' ')
        rows = words if len(words) > 1 else list(big)
        rh = H * 0.80 / len(rows)
        for i, t in enumerate(rows):
            f, b = fit(t, face, W * 0.80, rh * 0.78)
            d.text((W / 2 - (b[0] + b[2]) / 2, H * 0.08 + rh * (i + 0.5) - (b[1] + b[3]) / 2), t, font=f, fill=rgb(fg))
        f, b = fit(small.split(' - ')[0], 'cond', W * 0.8, H * 0.07)
        d.text((W / 2 - (b[0] + b[2]) / 2, H * 0.90 - (b[3] - b[1]) / 2), small.split(' - ')[0], font=f, fill=rgb(second))
    else:
        f, b = fit(big, face, W * 0.90, H * 0.56)
        d.text((W / 2 - (b[0] + b[2]) / 2, H * 0.38 - (b[1] + b[3]) / 2), big, font=f, fill=rgb(fg))
        f, b = fit(small, 'cond', W * 0.86, H * 0.19)
        d.text((W / 2 - (b[0] + b[2]) / 2, H * 0.82 - (b[1] + b[3]) / 2), small, font=f, fill=rgb(second))
    if neon:
        glow = im.filter(ImageFilter.GaussianBlur(min(W, H) * 0.05))
        im = Image.fromarray(np.clip(np.asarray(im).astype(float) + np.asarray(glow) * 1.1, 0, 255).astype(np.uint8))
    return im.resize((w, h), Image.LANCZOS)


def sheet_of(jobs, size=2048):
    """Packs boards into one square picture. jobs: [(key, shop, w, h, neon)] -> image, {key: (u0, v0, u1, v1)}, v upwards."""
    im = Image.new('RGB', (size, size), (90, 90, 90))
    uv, x, y, row = {}, 0, 0, 0
    for key, shop, w, h, neon in sorted(jobs, key=lambda j: -j[3]):
        if x + w > size:
            x, y, row = 0, y + row, 0
        im.paste(sign(shop, w, h, neon), (x, y))
        uv[key] = (x / size, 1 - (y + h) / size, (x + w) / size, 1 - y / size)
        x, row = x + w, max(row, h)
    if y + row > size:
        raise ValueError('too many signs')
    return im, uv
