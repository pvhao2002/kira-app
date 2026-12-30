"""What stands inside the shops, painted for pictures taken from close by: shelves, racks, menus, counters. Nothing here is a real brand.
A picture is a room's back wall seen straight on, `P` pixels to the metre, or something with an outline standing in front of it."""
import pickle

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from signs import fit, font, rgb
from tools import CACHE

P = 150
TRADES = [
    ('drug', ('THUỐC',)), ('phone', ('ĐIỆN THOẠI', 'GAME')), ('gold', ('VÀNG', 'MẮT KÍNH')), ('cloth', ('ÁO', 'LỤA', 'VẢI', 'GIÀY', 'TATTOO')), ('books', ('SÁCH', 'IN ', 'PHOTO')),
    ('hotel', ('KHÁCH SẠN', 'HOSTEL', 'PHÒNG TRỌ', 'NGÂN HÀNG')), ('hair', ('TÓC', 'SALON', 'GIẶT')), ('repair', ('SỬA XE', 'XE ĐẠP')), ('flower', ('HOA',)), ('lamp', ('ĐÈN',)),
    ('drink', ('CÀ PHÊ', 'TRÀ', 'KEM', 'BIA', 'BAR', 'PUB', 'KARAOKE', 'SÂN THƯỢNG', '居酒屋', '酒場', 'カラオケ', '抹茶')),
    ('food', ('PHỞ', 'BÁNH', 'BÚN', 'CƠM', 'XÔI', 'CHẢ', 'MÌ', 'MỲ', 'NEM', 'HẢI SẢN', 'ỐC', 'LẨU', 'ラーメン', 'らーめん', '寿司', '焼', 'うどん', '天ぷら', 'おでん', '海鮮', 'ĂN')),
]


def trade_of(word):
    word = word.upper()
    return next((t for t, keys in TRADES if any(k in word for k in keys)), 'goods')


class Picture:
    def __init__(s, wide, high, seed, ground=None):
        s.w, s.h, s.r = wide, high, np.random.default_rng(seed)
        s.a = np.zeros((int(high * P), int(wide * P), 4))
        if ground is not None:
            s.a[...] = (*[c / 255 for c in rgb(ground)], 1)

    def pick(s, *a):
        return a[s.r.integers(len(a))]

    def px(s, x0, x1, z0, z1):
        H, W = s.a.shape[:2]
        a, b = int(round(x0 * P)), int(round(x1 * P))
        c, d = H - int(round(z1 * P)), H - int(round(z0 * P))
        return max(a, 0), min(b, W), max(c, 0), min(d, H), a, b, c, d

    def patch(s, x0, x1, z0, z1, colour, shade=None, shape=None):
        """A rectangle; shade(u, v) brightens, shape(u, v) > 0 cuts it out; u to the right and v upwards, 0 to 1."""
        a, b, c, d, A, B, C, D = s.px(x0, x1, z0, z1)
        if b <= a or d <= c:
            return
        u, v = np.meshgrid((np.arange(a, b) + 0.5 - A) / max(1, B - A), 1 - (np.arange(c, d) + 0.5 - C) / max(1, D - C))
        col = np.array(rgb(colour)) / 255 if isinstance(colour, int) else colour
        k = np.ones_like(u) if shade is None else shade(u, v)
        m = np.ones_like(u) if shape is None else np.clip(shape(u, v) * min(B - A, D - C) + 0.5, 0, 1)
        out = np.clip(np.broadcast_to(col, (*u.shape, 3)) * np.minimum(k, 1)[..., None] + np.maximum(k - 1, 0)[..., None], 0, 1)
        t = s.a[c:d, a:b]
        t[..., :3] = t[..., :3] * (1 - m[..., None]) + out * m[..., None]
        t[..., 3] = np.maximum(t[..., 3], m)

    def words(s, x0, x1, z0, z1, text, face, colour):
        a, b, c, d, *_ = s.px(x0, x1, z0, z1)
        if b - a < 4 or d - c < 4:
            return
        f, box = fit(text, face, b - a, d - c)
        im = Image.new('L', (b - a, d - c))
        ImageDraw.Draw(im).text(((b - a) / 2 - (box[0] + box[2]) / 2, (d - c) / 2 - (box[1] + box[3]) / 2), text, font=f, fill=255)
        m = np.asarray(im)[..., None] / 255
        s.a[c:d, a:b, :3] = s.a[c:d, a:b, :3] * (1 - m) + np.array(rgb(colour)) / 255 * m

    def under(s, x0, x1, z, deep=0.10, much=0.55):
        """The shadow below an edge at z."""
        a, b, c, d, *_ = s.px(x0, x1, z - deep, z)
        if b > a and d > c:
            s.a[c:d, a:b, :3] *= 1 - much * np.exp(-np.linspace(0, 3, d - c))[:, None, None]

    # --- goods

    def round_(s, x0, x1, z0, z1, colour, gloss=0.35):
        s.patch(x0, x1, z0, z1, colour, lambda u, v: 0.42 + 0.62 * np.sin(np.pi * np.clip(u, 0, 1)) ** 0.8 + gloss * np.exp(-((u - 0.28) / 0.07) ** 2))

    def bottle(s, x, z, w, h):
        glass = s.pick(0x2f5a34, 0x5a3216, 0x8a2a1c, 0xc9d8d6, 0xd9942a, 0x1f4a6a, 0xb8c43a)
        s.round_(x, x + w, z, z + h * 0.66, glass)
        s.patch(x, x + w, z + h * 0.66, z + h * 0.80, glass, lambda u, v: 0.45 + 0.6 * np.sin(np.pi * u), lambda u, v: (0.5 - 0.36 * v) - np.abs(u - 0.5))
        s.round_(x + w * 0.34, x + w * 0.66, z + h * 0.78, z + h * 0.95, glass)
        s.round_(x + w * 0.31, x + w * 0.69, z + h * 0.93, z + h, s.pick(0xc83a2a, 0xe8c24a, 0xf0f0ea, 0x2a4a8a))
        lab = s.pick(0xf2ead8, 0xc22a24, 0x1f5a9a, 0xe8b83a, 0x2f7a4a)
        s.round_(x, x + w, z + h * 0.16, z + h * 0.48, lab, 0.1)
        s.round_(x, x + w, z + h * 0.28, z + h * 0.35, s.pick(0xffffff, 0x2a1a14, 0xd8a02a), 0.1)

    def tin(s, x, z, w, h):
        c = s.pick(0xc62a22, 0x1f6fb0, 0x2f8f4a, 0xe8a82a, 0xe8e6de, 0x7a2a6a, 0x26282c)
        s.round_(x, x + w, z, z + h, c, 0.5)
        s.round_(x, x + w, z + h * 0.30, z + h * 0.62, s.pick(0xffffff, 0xffe27a, 0x1a1a1c, 0xf6d9c0), 0.2)
        s.round_(x, x + w, z + h * 0.94, z + h, 0xb8bcbe)

    def bag(s, x, z, w, h):
        c = s.pick(0xd8342a, 0xf0a828, 0x3a8f3a, 0x2a6ab8, 0x8a3a8a, 0xf2d24a, 0xe86a9a)
        f = s.r.uniform(2, 4)
        s.patch(x, x + w, z, z + h, c, lambda u, v: 0.72 + 0.28 * np.sin(np.pi * u) + 0.16 * np.sin(f * u * 6 + v * 7) * (np.abs(v - 0.5) > 0.32) + 0.22 * np.exp(-((u + v * 0.3 - 0.45) / 0.06) ** 2), lambda u, v: 0.5 - np.abs(u - 0.5) + 0.012 * np.sin(v * 9) - 0.01)
        s.patch(x + w * 0.16, x + w * 0.84, z + h * 0.52, z + h * 0.76, s.pick(0xffffff, 0xffef9a, 0x7a1414), None, lambda u, v: 0.5 - np.hypot(u - 0.5, v - 0.5))
        s.patch(x + w * 0.22, x + w * 0.80, z + h * 0.14, z + h * 0.42, s.pick(0xe8c07a, 0xb5702a, 0xd8542a), lambda u, v: 0.75 + 0.3 * v, lambda u, v: 0.5 - np.hypot(u - 0.5, v - 0.5))

    def pack(s, x, z, w, h, colours=(0xe8e4da, 0xc23a2a, 0x2a5a9a, 0xe0a030, 0x3f7a4a, 0xd9c7a0, 0x6a3a6a)):
        c = s.pick(*colours)
        s.patch(x, x + w, z, z + h, c, lambda u, v: 0.86 + 0.14 * v - 0.4 * (u < 0.03) - 0.35 * (u > 0.97) + 0.12 * (v > 0.965))
        k = s.pick(0xffffff, 0x1c1c20, 0xffe08a)
        kind = s.r.integers(3)
        if kind == 0:
            s.patch(x + w * 0.06, x + w * 0.94, z + h * 0.55, z + h * 0.80, k)
        elif kind == 1:
            s.patch(x + w * 0.15, x + w * 0.85, z + h * 0.30, z + h * 0.82, k, None, lambda u, v: 0.5 - np.hypot(u - 0.5, v - 0.5))
        for q in range(3):
            s.patch(x + w * 0.12, x + w * s.r.uniform(0.5, 0.88), z + h * (0.10 + 0.07 * q), z + h * (0.13 + 0.07 * q), s.pick(0xf4f0e6, 0x2a2624))

    def book(s, x, z, w, h):
        c = s.pick(0x8a2a24, 0x1f3f6a, 0x2f5a3a, 0xd9c9a4, 0xe8e2d2, 0xc98a2a, 0x3a2f4a, 0x26282c, 0xb0563a, 0x5a8a9a)
        s.patch(x, x + w, z, z + h, c, lambda u, v: 0.60 + 0.45 * np.sin(np.pi * np.clip(u * 0.8 + 0.1, 0, 1)))
        for q in (0.12, 0.80):
            s.patch(x, x + w, z + h * q, z + h * (q + 0.03), 0xd8b45a, lambda u, v: 0.6 + 0.4 * np.sin(np.pi * u))
        s.patch(x + w * 0.35, x + w * 0.65, z + h * 0.24, z + h * 0.70, 0xe8dcb8 if sum(rgb(c)) < 380 else 0x3a2a20, lambda u, v: 0.4 + 0.6 * (np.sin(v * 70) > -0.2))

    def fold(s, x, z, w, h, c):
        n = max(2, int(h / 0.035))
        for q in range(n):
            s.patch(x + s.r.uniform(-0.006, 0.006), x + w + s.r.uniform(-0.006, 0.006), z + h * q / n, z + h * (q + 1) / n, c if q % 3 else s.pick(c, 0xe8e0d4, 0x8a93a4), lambda u, v: 0.55 + 0.5 * np.sin(np.pi * v) ** 0.6)

    def hung(s, x, z, w, h, c):
        """Something on a hanger, its hem at z, seen from the front or from the side."""
        f = [s.r.uniform(7, 13), s.r.uniform(0, 6), s.r.uniform(-1, 1)]
        s.patch(x, x + w, z, z + h, c, lambda u, v: 0.74 + 0.22 * np.sin(u * f[0] + f[1] + f[2] * v * 2) + 0.12 * v - 0.25 * np.abs(u - 0.5),
                lambda u, v: np.minimum(0.5 - 0.12 * (1 - v) * 0 - np.abs(u - 0.5) - 0.18 * np.clip((v - 0.86) / 0.14, 0, 1) ** 1.5, 1))

    def fruit(s, x, z, r, c):
        s.patch(x - r, x + r, z - r, z + r, c, lambda u, v: 0.45 + 0.6 * np.clip(1 - np.hypot(u - 0.4, v - 0.62) * 1.3, 0, 1) + 0.25 * np.exp(-((u - 0.36) ** 2 + (v - 0.68) ** 2) / 0.006), lambda u, v: 0.5 - np.hypot(u - 0.5, v - 0.5))

    # --- furniture

    def shelf(s, x0, x1, z0, z1, rows, fill, wood=0xb89468, back=0xe9e2d2):
        s.patch(x0, x1, z0, z1, back, lambda u, v: 0.72 + 0.2 * v)
        step = (z1 - z0) / rows
        for q in range(rows):
            z = z0 + q * step
            s.under(x0, x1, z + step, step * 0.7, 0.55)
            x = x0 + 0.05
            while x < x1 - 0.06:
                x += fill(x, z + 0.025, min(step * 0.80, 0.5), x1 - 0.04 - x)
            s.patch(x0, x1, z, z + 0.028, wood, lambda u, v: 0.8 + 0.25 * v)
            if s.r.random() < 0.7:       # prices
                for x in np.arange(x0 + 0.2, x1 - 0.1, 0.42):
                    s.patch(x, x + 0.06, z - 0.002, z + 0.026, s.pick(0xffffff, 0xffe04a))
        for x in (x0, x1 - 0.035):
            s.patch(x, x + 0.035, z0, z1, wood, lambda u, v: 0.65 + 0.35 * u)

    def mixed(s, kinds):
        """What a shelf holds: a few of one kind, then the next."""
        state = dict(left=0, kind=None, w=0.1, h=0.2)

        def fill(x, z, room, free):
            if state['left'] <= 0:
                kind = s.pick(*kinds)
                w = dict(bottle=0.075, tin=0.072, bag=0.19, pack=s.r.uniform(0.09, 0.24), book=0.035, fold=0.30)[kind]
                state.update(left=int(s.r.integers(3, 8)) if kind != 'book' else 14, kind=kind, w=w * s.r.uniform(0.9, 1.15), h=room * s.r.uniform(0.6, 1.0) if kind != 'tin' else min(room, 0.14),
                             c=s.pick(0x3a5a8a, 0xc8b8a0, 0xa83a34, 0x2f3338, 0xe6e2da, 0x6a8a6a, 0xd99aa4))
            state['left'] -= 1
            w = min(state['w'], free)
            if w < 0.03:
                return free
            h, kind = state['h'], state['kind']
            if kind == 'fold':
                s.fold(x, z, w, h, state['c'])
            elif kind == 'book':
                w = min(free, w * s.r.uniform(0.6, 1.5))
                s.book(x, z, w, h * s.r.uniform(0.82, 1.0))
            else:
                s.r, keep = np.random.default_rng(int(state['w'] * 1e6)), s.r      # the same goods side by side look the same
                getattr(s, kind)(x, z, w * 0.96, h)
                s.r = keep
            return w + s.r.uniform(0.0, 0.012) + (s.r.uniform(0.05, 0.12) if state['left'] <= 0 and s.r.random() < 0.3 else 0)
        return fill

    def rack(s, x0, x1, z, long=0.85, colours=(0x2f3f5f, 0xe8e2d6, 0xb03a34, 0x20242a, 0xc9a27a, 0x6a8a7a, 0xd98a9a, 0x8a93a8, 0xe0c25a)):
        s.under(x0, x1, z, 0.5, 0.3)
        x = x0 + 0.04
        while x < x1 - 0.1:
            c, n = s.pick(*colours), int(s.r.integers(2, 6))
            for _ in range(n):
                w = s.r.uniform(0.045, 0.085)
                if x + w > x1:
                    break
                l = long * s.r.uniform(0.75, 1.0)
                s.hung(x, z - 0.05 - l, w, l, c)
                x += w * 0.86
            if s.r.random() < 0.3 and x < x1 - 0.55:      # one turned to the front
                s.hung(x, z - 0.05 - long * 0.8, 0.48, long * 0.8, s.pick(*colours))
                x += 0.5
        s.patch(x0, x1, z - 0.012, z + 0.014, 0xc4c8ca, lambda u, v: 0.6 + 0.6 * v)

    def menu(s, x0, x1, z0, z1, title, dishes, ground, ink, plate=True):
        s.under(x0, x1 + 0.02, z0, 0.10, 0.4)
        s.patch(x0, x1, z0, z1, ground, lambda u, v: 0.9 + 0.1 * v)
        s.patch(x0, x1, z1 - 0.012, z1, ink)
        s.words(x0 + 0.05, x1 - 0.05, z1 - 0.20, z1 - 0.04, title, 'sans', ink)
        rows = max(1, int((z1 - z0 - 0.25) / 0.085))
        cols = max(1, int((x1 - x0) / 0.9))
        for c in range(cols):
            a = x0 + 0.05 + (x1 - x0 - 0.05) * c / cols
            b = x0 + (x1 - x0) * (c + 1) / cols - 0.05
            if plate and c == cols - 1 and cols > 1:
                k = int((z1 - z0 - 0.25) / 0.34)
                for q in range(max(1, k)):
                    s.dish((a + b) / 2, z0 + 0.20 + q * 0.34, min(0.15, (b - a) / 2.4))
                continue
            for q in range(rows):
                z = z1 - 0.29 - q * 0.085
                if z < z0 + 0.02:
                    break
                s.words(a, a + (b - a) * 0.68, z, z + 0.062, dishes[(q + c * 5) % len(dishes)], 'cond', ink)
                s.words(b - (b - a) * 0.24, b, z, z + 0.062, f'{s.r.integers(3, 13) * 5}.000', 'cond', ink)

    def dish(s, x, z, r):
        s.fruit(x, z, r, 0xf0eee6)
        s.fruit(x, z, r * 0.78, s.pick(0xd9a441, 0xb5542a, 0xc8d08a))
        for _ in range(9):
            a, q = s.r.uniform(0, 6.3), s.r.uniform(0, r * 0.5)
            s.fruit(x + np.cos(a) * q, z + np.sin(a) * q, r * s.r.uniform(0.12, 0.26), s.pick(0x8a3a1a, 0x4f8a2a, 0xe8d9a8, 0xd8392a, 0x6a2a14))

    def cooler(s, x0, x1, z0, z1):
        """A fridge with a glass door, full of drinks, a lit sign on top."""
        s.patch(x0, x1, z0, z1, s.pick(0xc42a24, 0x1f5fa8, 0xe8e8e4, 0x1f7a4a), lambda u, v: 0.75 + 0.3 * np.sin(np.pi * u))
        s.patch(x0 + 0.03, x1 - 0.03, z1 - 0.22, z1 - 0.03, 0xf4f6f6, lambda u, v: 1.0 + 0 * u)
        s.words(x0 + 0.06, x1 - 0.06, z1 - 0.20, z1 - 0.05, 'NƯỚC LẠNH', 'sans', 0x1f5fa8)
        a, b, c, d = x0 + 0.05, x1 - 0.05, z0 + 0.22, z1 - 0.26
        s.shelf(a, b, c, d, max(3, int((d - c) / 0.27)), s.mixed(('bottle', 'tin', 'bottle')), 0xc8ccce, 0xf2f6f8)
        s.patch(a, b, c, d, np.array((0.92, 0.97, 1.0)), None, lambda u, v: np.where(np.abs(u + v * 0.35 - 0.75) < 0.05, 0.02, -1) * 0.0 - 1)
        s.patch(b - 0.05, b - 0.025, (c + d) / 2 - 0.2, (c + d) / 2 + 0.2, 0x2a2c2e, lambda u, v: 0.6 + u)
        for q in np.arange(x0 + 0.08, x1 - 0.06, 0.04):
            s.patch(q, q + 0.018, z0 + 0.05, z0 + 0.17, 0x1c1e20)

    def tiles(s, x0, x1, z0, z1, colour, size=0.2):
        r = s.r.integers(1 << 30)

        def shade(u, v):
            U, V = u * (x1 - x0) / size, v * (z1 - z0) / size
            tone = np.sin(np.floor(U) * 12.99 + np.floor(V) * 78.2 + r % 100) * 0.035
            return 0.90 + tone - 0.28 * ((U % 1 < 0.05) | (V % 1 < 0.05)) + 0.05 * v
        s.patch(x0, x1, z0, z1, colour, shade)

    def frame(s, x0, x1, z0, z1):
        s.under(x0, x1, z0, 0.06, 0.4)
        s.patch(x0, x1, z0, z1, s.pick(0x3a2a1c, 0xb8924a, 0x22242a))
        a, b, c = [np.array(rgb(k)) / 255 for k in s.pick((0x7ab0d0, 0x4a7a4a, 0xd8c08a), (0xe8b06a, 0x8a4a5a, 0x2a3a5a), (0xd8d4c8, 0xa8503a, 0x3a4a3a))]
        w = s.r.uniform(2, 6)
        x0, x1, z0, z1 = x0 + 0.03, x1 - 0.03, z0 + 0.03, z1 - 0.03
        s.patch(x0, x1, z0, z1, a, lambda u, v: 0.8 + 0.3 * v)
        s.patch(x0, x1, z0, z1, b, lambda u, v: 0.7 + 0.5 * v, lambda u, v: 0.45 + 0.12 * np.sin(u * w * 2) - v)
        s.patch(x0, x1, z0, z1, c, None, lambda u, v: 0.16 + 0.06 * np.sin(u * w * 3 + 2) - v)

    def clock(s, x, z, r=0.17):
        s.fruit(x, z, r, 0x2a2c30)
        s.patch(x - r * 0.86, x + r * 0.86, z - r * 0.86, z + r * 0.86, 0xf6f4ee, None, lambda u, v: 0.5 - np.hypot(u - 0.5, v - 0.5))
        s.patch(x - 0.008, x + 0.008, z, z + r * 0.62, 0x1a1a1c)
        s.patch(x, x + r * 0.45, z - 0.007, z + 0.007, 0x1a1a1c)

    def altar(s, x, z):
        """The little red altar on the floor by the door that every shop has."""
        s.patch(x, x + 0.46, z, z + 0.50, 0x8a1a14, lambda u, v: 0.7 + 0.35 * v)
        s.patch(x + 0.05, x + 0.41, z + 0.06, z + 0.40, 0x3a0a08)
        s.patch(x - 0.03, x + 0.49, z + 0.42, z + 0.52, 0xd8a02a, lambda u, v: 0.7 + 0.3 * np.sin(u * 60))
        for q, c in ((0.15, 0xe8c07a), (0.31, 0xe8c07a)):
            s.fruit(x + q, z + 0.24, 0.05, c)
            s.patch(x + q - 0.06, x + q + 0.06, z + 0.07, z + 0.20, 0xc23a24, lambda u, v: 0.6 + 0.5 * v)
        for q in (0.07, 0.39):
            s.fruit(x + q, z + 0.30, 0.018, 0xffb060)

    def image(s):
        return Image.fromarray(np.round(np.clip(s.a, 0, 1) * 255).astype(np.uint8), 'RGBA')


FOOD = ['Phở tái', 'Phở nạm', 'Bún bò', 'Bún chả', 'Cơm tấm', 'Bánh cuốn', 'Nem rán', 'Gỏi cuốn', 'Mì xào bò', 'Trứng ốp', 'Trà đá', 'Nước mía', 'Chè đậu', 'Cơm gà']
DRINK = ['Cà phê đen', 'Cà phê sữa', 'Bạc xỉu', 'Trà đào', 'Trà tắc', 'Sinh tố bơ', 'Nước cam', 'Sữa chua đá', 'Trà sữa', 'Soda chanh', 'Bia tươi', 'Dừa tươi']


def room(trade, wide, high, seed, night=False):
    """The back wall of a room, with what stands in front of it."""
    s = Picture(wide, high, seed, 0xe6dfd0)
    wall = dict(food=0xe9e4d6, drink=0x6a4a34 if s.r.random() < 0.5 or night else 0xd8cbb4, drug=0xf0f4f2, hotel=0xd9c8a8, hair=0xd8d4da, repair=0xb8bcb8, books=0xe4dcc8, cloth=0xeae4dc).get(trade, 0xe6dfd0)
    s.patch(0, wide, 0, high, wall, lambda u, v: 0.86 + 0.16 * v)
    top = min(high - 0.1, 2.75)
    if trade == 'food':
        s.tiles(0, wide, 0, 1.5, s.pick(0xe8ecea, 0xd4e0d8, 0xe8d8b8, 0xbcd0d8))
        m = min(wide - 0.7, 1.9)
        a = s.r.uniform(0.2, max(0.21, wide - m - 0.2))
        ground, ink = s.pick((0xb3161a, 0xffe9a0), (0xf6efd8, 0x9c1c14), (0x1f4a30, 0xf6e8b0), (0xffd23a, 0xa31414))
        s.menu(a, a + m, 1.55, min(top, 2.7), 'THỰC ĐƠN', FOOD, ground, ink)
        x = 0.1 if a > 0.95 else a + m + 0.12
        if x + 0.72 < wide:
            s.cooler(x, x + 0.70, 0.0, 1.95)
        s.shelf(a, a + m, 1.08, 1.46, 1, s.mixed(('bottle', 'tin')), 0x9aa0a2, wall)
    elif trade == 'drink':
        q = min(0.45, 1.0 / wide)
        b = wide * (1 - q)
        wood = s.pick(0x7a5232, 0xa8845a, 0x3a2c24)
        s.shelf(0.15, b - 0.1, 1.05, top, 4, s.mixed(('bottle', 'bottle', 'bottle', 'tin')), wood, 0x4a382a if night else 0x8a6a4c)
        s.menu(b, wide - 0.12, 1.2, min(top, 2.5), 'MENU', DRINK, 0x23282a, 0xf2ead2, False)
        s.patch(0, wide, 0, 1.0, wood, lambda u, v: 0.62 + 0.10 * np.sin(np.floor(u * wide / 0.14) * 7.7) + 0.2 * v - 0.3 * ((u * wide / 0.14) % 1 < 0.05))
    elif trade == 'cloth':
        half = wide * s.r.uniform(0.45, 0.7)
        s.rack(0.12, half, 2.35, 0.85)
        s.rack(0.12, half, 1.25, 0.8)
        s.shelf(half + 0.12, wide - 0.12, 0.1, top, 6, s.mixed(('fold',)), 0xcab090, 0xf2ece2)
    elif trade == 'books':
        s.shelf(0.1, wide - 0.1, 0.1, top, 7, s.mixed(('book', 'book', 'book', 'pack')), 0x9a7448, 0xd8c8a8)
    elif trade == 'drug':
        s.shelf(0.1, wide - 0.1, 0.9, top, 6, s.mixed(('pack', 'pack', 'bottle')), 0xf0f2f2, 0xffffff)
        for x in np.arange(0.1, wide - 0.5, 0.6):
            s.patch(x + 0.01, x + 0.59, 0.05, 0.85, 0xf4f6f4, lambda u, v: 0.85 + 0.15 * v - 0.3 * ((u < 0.02) | (v > 0.98)))
        s.patch(wide / 2 - 0.16, wide / 2 + 0.16, top - 0.02, top + 0.30, 0x0b8a4b, None, lambda u, v: 0.5 - np.minimum(np.maximum(np.abs(u - 0.5) * 3, np.abs(v - 0.5)), np.maximum(np.abs(u - 0.5), np.abs(v - 0.5) * 3)))
    elif trade in ('phone', 'gold'):
        n = max(2, int(wide / 0.95))
        for i in range(n):
            a = 0.1 + (wide - 0.2) * i / n
            b = a + (wide - 0.2) / n - 0.08
            if trade == 'phone' and i % 2:
                s.frame(a, b, 1.35, top)
                continue
            s.patch(a, b, 1.25, top, 0xffffff if trade == 'phone' else 0x5a1420, lambda u, v: 0.85 + 0.2 * v)
            for z in np.arange(1.35, top - 0.2, 0.26 if trade == 'phone' else 0.2):
                for x in np.arange(a + 0.07, b - 0.08, 0.13):
                    if trade == 'phone':
                        c = s.pick(0x1c1e22, 0x3a6ab0, 0xd8a0b0, 0xe8e4dc, 0x2f7a5a)
                        s.patch(x, x + 0.085, z, z + 0.17, c, lambda u, v: 0.8 + 0.4 * (u + v > 1.2))
                        s.patch(x + 0.006, x + 0.079, z + 0.01, z + 0.16, s.pick(0x7ad0e8, 0xe87ab0, 0xf0c25a, 0x5a6ae8), lambda u, v: 0.4 + 0.7 * v)
                    else:
                        s.fruit(x + 0.04, z + 0.06, 0.035, 0xe8b83a)
                        s.fruit(x + 0.04, z + 0.06, 0.020, 0x5a1420)
        s.patch(0.1, wide - 0.1, 0.1, 1.05, 0xdfe6e8, lambda u, v: 0.75 + 0.3 * v)
    elif trade == 'hotel':
        s.patch(0, wide, 0, 1.15, 0x5a3a24, lambda u, v: 0.7 + 0.08 * np.sin(u * wide * 60) + 0.2 * v)
        for i, z in enumerate((1.45, 1.75, 2.05)):
            for x in np.arange(0.25, min(wide * 0.5, 1.8), 0.24):
                s.patch(x, x + 0.21, z, z + 0.25, 0x4a2f1c, lambda u, v: 0.5 + 0.4 * v)
                if s.r.random() < 0.7:
                    s.patch(x + 0.09, x + 0.12, z + 0.05, z + 0.18, 0xd8b04a, lambda u, v: 0.7 + 0.5 * u)
        for i in range(3):
            x = min(wide * 0.5, 1.8) + 0.45 + i * 0.5
            if x < wide - 0.2:
                s.clock(x, 2.25)
        if wide > 3:
            s.frame(wide * 0.56, wide - 0.35, 1.35, 1.95)
    elif trade == 'hair':
        for x in np.arange(0.25, wide - 0.8, 1.05):
            s.patch(x, x + 0.80, 0.9, 2.25, 0xe8e4de)
            s.patch(x + 0.04, x + 0.76, 0.94, 2.21, 0x9ab0b8, lambda u, v: 0.6 + 0.5 * v + 0.12 * (np.abs(u + v * 0.4 - 0.8) < 0.06))
            s.shelf(x, x + 0.8, 0.62, 0.92, 1, s.mixed(('bottle', 'tin')), 0xf0ece4, wall)
            s.patch(x + 0.15, x + 0.65, 0.28, 0.85, 0x24262a, lambda u, v: 0.6 + 0.7 * np.sin(np.pi * u) * v, lambda u, v: 0.5 - np.maximum(np.abs(u - 0.5), np.abs(v - 0.5)) ** 1.2 - 0.02)
    elif trade == 'repair':
        s.patch(0.15, wide - 0.15, 1.0, top, 0xd8c49a, lambda u, v: 0.85 + 0.1 * v - 0.25 * (((u * wide / 0.05) % 1 < 0.25) & ((v * 1.7 / 0.05) % 1 < 0.25)))
        for _ in range(int(wide * 7)):
            x, z, l = s.r.uniform(0.25, wide - 0.35), s.r.uniform(1.1, top - 0.45), s.r.uniform(0.15, 0.32)
            s.patch(x, x + 0.022, z, z + l, 0x9aa2a8, lambda u, v: 0.6 + 0.6 * u)
            s.patch(x - 0.012, x + 0.034, z - 0.10, z + 0.02, s.pick(0xc62a22, 0x1f1f22, 0xe8a82a), lambda u, v: 0.6 + 0.5 * np.sin(np.pi * u))
        for x in np.arange(0.35, wide - 0.3, 0.52):
            for r, c in ((0.29, 0x1c1d20), (0.20, 0x8a9094), (0.18, 0xb8bcb8)):
                s.fruit(x, 0.45, r, c)
    elif trade == 'flower':
        for tier in (1.45, 0.95, 0.45, 0.0):      # buckets on steps, the back ones first
            s.patch(0.05, wide - 0.05, tier - 0.05, tier, 0x8a6a48, lambda u, v: 0.7 + 0.4 * v)
            for x in np.arange(0.12, wide - 0.3, 0.36):
                for _ in range(26):
                    s.fruit(x + 0.15 + s.r.normal(0, 0.075), tier + 0.30 + abs(s.r.normal(0, 0.09)), s.r.uniform(0.018, 0.04), s.pick(0x3a6a2a, 0x558a3a, 0x2f5526))
                c = s.pick(0xe0385a, 0xf6e6ea, 0xf2b82a, 0xb84aa8, 0xf07a3a, 0xf4f0e2)
                for _ in range(22):
                    p, q, r = x + 0.15 + s.r.normal(0, 0.085), tier + 0.43 + s.r.normal(0, 0.06), s.r.uniform(0.022, 0.036)
                    s.fruit(p, q, r, c)
                    s.fruit(p, q, r * 0.4, 0xd8a03a)
                s.patch(x, x + 0.30, tier, tier + 0.30, s.pick(0x5a8a9a, 0xd8d4c8, 0x3a5a4a, 0xb8462f), lambda u, v: 0.5 + 0.6 * np.sin(np.pi * u), lambda u, v: 0.5 - np.abs(u - 0.5) - 0.07 * (1 - v))
    elif trade == 'lamp':
        for _ in range(int(wide * 16)):
            x, z = s.r.uniform(0.1, wide - 0.1), s.r.uniform(0.5, top)
            r = s.r.uniform(0.09, 0.2)
            s.patch(x - 0.004, x + 0.004, z, high, 0x3a2a20)
            s.patch(x - r, x + r, z - r, z + r, s.pick(0xe8342a, 0xf0a828, 0xe86a9a, 0x3a9a6a, 0x3a7ad0), lambda u, v: 0.65 + 0.5 * np.exp(-((u - 0.5) ** 2 + (v - 0.5) ** 2) / 0.08) - 0.15 * (np.abs(np.sin(u * 14)) < 0.2), lambda u, v: 0.5 - np.hypot(u - 0.5, (v - 0.5) * 1.15))
    else:
        n = max(1, int(wide / 2.2))
        q = wide - (0.85 if wide > 2.4 else 0.1)
        for i in range(n):
            s.shelf(0.1 + (q - 0.1) * i / n, 0.05 + (q - 0.1) * (i + 1) / n, 0.08, top, 6, s.mixed(('pack', 'bag', 'bottle', 'tin', 'pack')))
        if wide > 2.4:
            s.cooler(wide - 0.80, wide - 0.08, 0.0, 2.05)
    if s.r.random() < 0.5:
        s.altar(s.r.uniform(0.1, max(0.11, wide - 0.6)), 0.0)
    if top < high - 0.35 and trade not in ('hotel',):
        s.clock(s.r.uniform(0.4, max(0.41, wide - 0.4)), top + 0.2, 0.13)
    return s.image()


def counter(trade, wide, seed):
    """The front of a counter with what stands on it, an outline of its own."""
    s = Picture(wide, 1.55, seed)
    glassy = trade in ('drug', 'phone', 'gold', 'goods', 'food')
    wood = s.pick(0x8a5a34, 0x6a4630, 0xd8d0c0, 0x3a4a52, 0xb8946a)
    if glassy:
        s.shelf(0.02, wide - 0.02, 0.32, 0.92, 2, s.mixed(('pack', 'tin') if trade != 'food' else ('fold', 'tin')), 0xb8bec0, 0xf0f2ee)
        s.patch(0, wide, 0, 0.34, wood, lambda u, v: 0.65 + 0.3 * v)
    else:
        s.patch(0, wide, 0, 0.94, wood, lambda u, v: 0.62 + 0.3 * v - 0.22 * ((u * wide / 0.45) % 1 < 0.02))
    s.patch(-0.02, wide + 0.02, 0.92, 0.97, 0xe0dcd4 if s.r.random() < 0.5 else 0x3a2c22, lambda u, v: 0.75 + 0.35 * v)
    x = 0.06
    while x < wide - 0.25:
        k = s.r.integers(5)
        if k == 0:
            s.patch(x, x + 0.34, 1.05, 1.30, 0x1c1e22, lambda u, v: 0.8 + 0.4 * v)
            s.patch(x + 0.12, x + 0.22, 0.97, 1.06, 0x2a2c30)
            x += 0.42
        elif k == 1:
            for q in range(3):
                s.bottle(x + q * 0.085, 0.97, 0.075, 0.26)
            x += 0.30
        elif k == 2:
            s.round_(x, x + 0.18, 0.97, 1.22, 0xdfe8ea, 0.6)
            for _ in range(14):
                s.fruit(x + s.r.uniform(0.03, 0.15), s.r.uniform(1.0, 1.16), 0.018, s.pick(0xe8342a, 0xf0c02a, 0x3a9a4a, 0xe88ab0))
            s.round_(x - 0.005, x + 0.185, 1.21, 1.25, 0xc83a2a)
            x += 0.24
        elif k == 3:
            s.round_(x + 0.03, x + 0.15, 0.97, 1.08, 0xa8603a)
            for _ in range(26):
                a, l = s.r.uniform(-1.2, 1.2), s.r.uniform(0.05, 0.24)
                s.fruit(x + 0.09 + np.sin(a) * l * 0.7, 1.08 + np.cos(a) * l, 0.022, s.pick(0x3a6a2a, 0x558a3a, 0x2f5526))
            x += 0.26
        else:
            s.pack(x, 0.97, 0.22, 0.16)
            x += 0.28
        x += s.r.uniform(0.0, 0.25)
    return s.image()


def somebody(name, clip, share, yaw):
    """One of walkers.py as a picture with an outline."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    kept = pickle.loads((CACHE / f'walker-{name}.pkl').read_bytes())
    m = kept['near']
    n = next(c for c in kept['clips'] if c[0] == clip)[1]
    b = np.frombuffer(bytes(kept['tables'][clip]), np.uint8).astype(int)
    cols = len(b) // 2 // n
    z = b.reshape(cols, 2, n)[:, 0] | b.reshape(cols, 2, n)[:, 1] << 8
    d = np.where(z & 1, -(z + 1) // 2, z // 2)
    rows = ((np.cumsum(d, 1) + 32768) % 65536 - 32768).T.reshape(n, -1, 7)[int(share * n) % n]
    q = rows[:, :4] / np.linalg.norm(rows[:, :4], axis=1, keepdims=True)
    x, y, z, w = q.T
    R = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], 1).reshape(-1, 3, 3)
    t = rows[:, 4:] / 8192
    G = lambda p: np.c_[-p[:, 0], p[:, 2], p[:, 1]]
    v0, n0, j, s = G(m['v']), G(m['n']), m['j'], m['w'] / 255
    v = sum(s[:, k, None] * (np.einsum('nij,nj->ni', R[j[:, k]], v0) + t[j[:, k]]) for k in range(3))
    N = sum(s[:, k, None] * np.einsum('nij,nj->ni', R[j[:, k]], n0) for k in range(3))
    F = m['f'] if clip == 'phone' else m['f'][m['flag'][m['f'][:, 0]] == 0]
    c, e = np.cos(yaw), np.sin(yaw)
    turn = np.array([[c, 0, e], [0, 1, 0], [-e, 0, c]])
    v, N = v @ turn.T, N @ turn.T
    W, H = int(1.0 * P), int(1.85 * P)
    k = 3
    X, Y = np.meshgrid((np.arange(W * k) + 0.5) / P / k - 0.5, 1.85 - (np.arange(H * k) + 0.5) / P / k)
    o = np.stack([X, Y, np.full_like(X, 3.0)], -1).reshape(-1, 3)
    sc = rtcs.EmbreeScene()
    TriangleMesh(sc, v[F].astype(np.float32))
    hit = sc.run(o.astype(np.float32), np.tile((0, 0, -1), (len(o), 1)).astype(np.float32), output=True)
    ok = hit['primID'] >= 0
    B, T = np.c_[1 - hit['u'] - hit['v'], hit['u'], hit['v']][ok], F[hit['primID'][ok]]
    uv = (m['uv'][T] * B[..., None]).sum(1)
    S = kept['colour'].shape[0]
    at = np.clip(uv.astype(int), 0, S - 1)
    up = (N[T] * B[..., None]).sum(1)
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    im = np.zeros((len(o), 4))
    im[ok, :3] = kept['colour'][at[:, 1], at[:, 0], :3] * (0.62 + 0.25 * up[:, 1:2] + 0.20 * up[:, 2:3])
    im[ok, 3] = 1
    im = im.reshape(H, k, W, k, 4).sum((1, 3))
    a = im[..., 3:] / (k * k)
    im[..., :3] /= np.maximum(im[..., 3:], 1e-6)
    return Image.fromarray(np.round(np.clip(np.dstack([im[..., :3], a]), 0, 1) * 255).astype(np.uint8), 'RGBA')
